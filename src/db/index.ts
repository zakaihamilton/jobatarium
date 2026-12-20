import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { headers } from "next/headers";
import { Pool } from "pg";
import {
  closeWorkloadTunnel,
  createWorkloadPgPool,
  DEFAULT_NANOGRES_IDENTITY_URL,
  localConnectionString,
  openWorkloadTunnel,
  requestWorkloadCredential,
  type WorkloadTunnel,
} from "./nanogres-tunnel";
import * as schema from "./schema";

type ConnectionHandle = {
  pool: Pool;
  db: ReturnType<typeof drizzle>;
  expiresAt: number;
  isAlive: () => boolean;
  close: () => Promise<void>;
};

const pools = new Map<"runtime" | "migration", ConnectionHandle>();
const pending = new Map<"runtime" | "migration", Promise<ConnectionHandle>>();

async function getOidcToken(): Promise<string> {
  try {
    // On Vercel, this request-scoped token is fresher than the build-time env token.
    const fromRequest = (await headers()).get("x-vercel-oidc-token")?.trim();
    if (fromRequest) return fromRequest;
  } catch {
    // Migration scripts use the Vercel token pulled into the environment.
  }
  const fromEnvironment = process.env.VERCEL_OIDC_TOKEN?.trim();
  if (fromEnvironment) return fromEnvironment;
  throw new Error("A Vercel OIDC token is required to reach Nanogres.");
}

function connectionTarget(kind: "runtime" | "migration") {
  const organizationId = process.env.NANOGRES_ORGANIZATION_ID?.trim();
  const database = process.env.NANOGRES_DATABASE?.trim();
  const role =
    kind === "runtime"
      ? process.env.NANOGRES_RUNTIME_ROLE?.trim()
      : process.env.NANOGRES_MIGRATION_ROLE?.trim();
  if (!organizationId || !database || !role) {
    throw new Error("Set NANOGRES_ORGANIZATION_ID, NANOGRES_DATABASE, and the matching role.");
  }
  return {
    organizationId,
    database,
    role,
    endpoint: process.env.NANOGRES_IDENTITY_URL?.trim() || DEFAULT_NANOGRES_IDENTITY_URL,
  };
}

function createLocalConnection(connectionString: string, kind: "runtime" | "migration") {
  const pool = new Pool({
    connectionString,
    max: kind === "runtime" ? 10 : 1,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  let closed = false;
  const handle: ConnectionHandle = {
    pool,
    db: drizzle(pool, { schema }),
    expiresAt: Number.POSITIVE_INFINITY,
    isAlive: () => !closed,
    close: async () => {
      if (closed) return;
      closed = true;
      await pool.end().catch(() => undefined);
    },
  };
  pool.on("error", () => {
    if (pools.get(kind) !== handle) return;
    pools.delete(kind);
    void handle.close();
  });
  return handle;
}

async function getConnection(kind: "runtime" | "migration"): Promise<ConnectionHandle> {
  const waiting = pending.get(kind);
  if (waiting) return waiting;
  const current = pools.get(kind);
  if (current && current.expiresAt > Date.now() + 60_000 && current.isAlive()) return current;
  if (current) {
    pools.delete(kind);
    void current.close();
  }

  const next = (async () => {
    const localUrl = localConnectionString();
    if (localUrl) {
      const handle = createLocalConnection(localUrl, kind);
      pools.set(kind, handle);
      return handle;
    }

    const target = connectionTarget(kind);
    const { credential, sshPrivateKey } = await requestWorkloadCredential({
      ...target,
      oidcToken: await getOidcToken(),
      expectedPooling: kind === "runtime" ? "transaction" : "session",
      label: "workload",
    });
    const tunnel: WorkloadTunnel = await openWorkloadTunnel(credential, sshPrivateKey);
    const pool = createWorkloadPgPool({
      credential,
      port: tunnel.port,
      max: kind === "runtime" ? 10 : 1,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      maxLifetimeSeconds: 600,
      applicationName: "jobatarium",
    });
    const handle: ConnectionHandle = {
      pool,
      db: drizzle(pool, { schema }),
      expiresAt: Date.parse(credential.expiresAt),
      isAlive: tunnel.isAlive,
      close: async () => {
        await pool.end().catch(() => undefined);
        await closeWorkloadTunnel(tunnel);
      },
    };
    const invalidate = () => {
      if (pools.get(kind) !== handle) return;
      pools.delete(kind);
      void handle.close();
    };
    tunnel.ssh.once("close", invalidate);
    tunnel.webSocket.once("close", invalidate);
    tunnel.webSocket.once("error", invalidate);
    pool.on("error", invalidate);
    pools.set(kind, handle);
    return handle;
  })().finally(() => pending.delete(kind));
  pending.set(kind, next);
  return next;
}

export async function getPool(kind: "runtime" | "migration" = "runtime") {
  return (await getConnection(kind)).pool;
}

export async function closeDatabase(kind: "runtime" | "migration" = "runtime") {
  const connection = pools.get(kind);
  if (!connection) return;
  pools.delete(kind);
  await connection.close();
}
