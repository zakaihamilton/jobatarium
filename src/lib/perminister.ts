import "server-only";

import { cookies } from "next/headers";
import { apiError } from "./api-response";

export const SESSION_COOKIE = "jobatarium_session";
export const ORGANIZATION_COOKIE = "jobatarium_organization_id";
const PRODUCT_ID = (process.env.PERMINISTER_PRODUCT_ID ?? "jobatarium").trim().toLowerCase();

const requestTimeout = 8_000;

export type PerministerOrganization = {
  organizationId: string;
  organizationName: string;
  organizationRole?: string;
  productId: string;
  permissions?: unknown[];
  resourceRoles?: Array<{
    scope: { kind: string; organizationId: string; productId: string };
    role: string | null;
    actions: string[];
  }>;
};

export type PerministerSession = {
  authenticated: true;
  account: {
    subjectId: string;
    email: string | null;
    username?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  };
  session: { expiresAt: string; createdAt?: string };
  organizations: PerministerOrganization[];
  token: string;
};

export type AuthorizedActor = {
  organizationId: string;
  token: string;
  source: "session" | "api-key";
  subjectId?: string;
  servicePrincipalId?: string;
};

export type PerministerConfig = {
  baseUrl: string;
  appOrigin: string;
  clientId: string;
  clientSecret: string;
};

function parseOrigin(value: string | undefined, allowLocalHttp: boolean): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const isLocalHttp =
      allowLocalHttp &&
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if (
      (!isLocalHttp && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function getPerministerConfig(): PerministerConfig | null {
  const dev = process.env.NODE_ENV !== "production";
  const baseUrl = parseOrigin(process.env.PERMINISTER_URL ?? "https://www.perminister.com", dev);
  const appOrigin = parseOrigin(
    process.env.JOBATARIUM_APP_ORIGIN ?? (dev ? "http://localhost:3000" : undefined),
    dev,
  );
  const clientId = process.env.PERMINISTER_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.PERMINISTER_APP_CLIENT_SECRET?.trim();
  if (!baseUrl || !appOrigin || !clientId || !clientSecret) return null;
  return { baseUrl, appOrigin, clientId, clientSecret };
}

function sessionHeaders(config: PerministerConfig, token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    "X-Perminister-Client-Id": config.clientId,
    "X-Perminister-Client-Secret": config.clientSecret,
  };
}

function isSession(value: unknown): value is Omit<PerministerSession, "token"> {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  if (
    payload.authenticated !== true ||
    typeof payload.account !== "object" ||
    payload.account === null
  ) {
    return false;
  }
  const account = payload.account as Record<string, unknown>;
  const session = payload.session as Record<string, unknown> | null;
  return (
    typeof account.subjectId === "string" &&
    (typeof account.email === "string" || account.email === null) &&
    session !== null &&
    typeof session === "object" &&
    typeof session.expiresAt === "string" &&
    Number.isFinite(Date.parse(session.expiresAt)) &&
    Array.isArray(payload.organizations) &&
    payload.organizations.every((organization) => {
      if (typeof organization !== "object" || organization === null) return false;
      const record = organization as Record<string, unknown>;
      return (
        typeof record.organizationId === "string" &&
        typeof record.organizationName === "string" &&
        typeof record.productId === "string"
      );
    })
  );
}

export async function validateSession(
  token: string,
  config = getPerministerConfig(),
  organizationId?: string,
): Promise<Omit<PerministerSession, "token"> | null> {
  if (!config) return null;
  try {
    const url = new URL("/api/auth/consumer/session", config.baseUrl);
    if (organizationId) url.searchParams.set("organization_id", organizationId);
    const response = await fetch(url, {
      headers: sessionHeaders(config, token),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isSession(body) ? body : null;
  } catch {
    return null;
  }
}

export async function getCurrentSession(): Promise<PerministerSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const organizationId = (await cookies()).get(ORGANIZATION_COOKIE)?.value;
  const session = await validateSession(token, undefined, organizationId);
  return session ? { ...session, token } : null;
}

export function jobatariumOrganizations(session: PerministerSession) {
  return session.organizations.filter(
    (organization) => organization.productId.toLowerCase() === PRODUCT_ID,
  );
}

export async function getSelectedOrganization(session: PerministerSession) {
  const organizations = jobatariumOrganizations(session);
  const selectedId = (await cookies()).get(ORGANIZATION_COOKIE)?.value?.toLowerCase();
  return (
    organizations.find((item) => item.organizationId.toLowerCase() === selectedId) ??
    organizations[0] ??
    null
  );
}

export async function revokeSession(token: string) {
  const config = getPerministerConfig();
  if (!config) return;
  try {
    await fetch(new URL("/api/auth/consumer/session", config.baseUrl), {
      method: "DELETE",
      headers: sessionHeaders(config, token),
      cache: "no-store",
      signal: AbortSignal.timeout(requestTimeout),
    });
  } catch {
    // Clear the local session even if the identity service is unavailable.
  }
}

async function authorizeToken(
  token: string,
  source: "session" | "api-key",
  organizationId: string,
  action: string,
): Promise<AuthorizedActor | Response> {
  const config = getPerministerConfig();
  if (!config) return apiError("Authentication is not configured.", 503);
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
    if (source === "session") {
      headers["X-Perminister-Client-Id"] = config.clientId;
      headers["X-Perminister-Client-Secret"] = config.clientSecret;
    }
    const response = await fetch(new URL("/api/authorize", config.baseUrl), {
      method: "POST",
      headers,
      body: JSON.stringify({
        organizationId,
        productId: PRODUCT_ID,
        resourceKind: "product",
        action,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    });
    if (response.status >= 500) return apiError("Perminister is temporarily unavailable.", 503);
    if (!response.ok) return apiError("Perminister denied this action.", 403);
    const result: unknown = await response.json();
    if (
      typeof result !== "object" ||
      result === null ||
      (result as Record<string, unknown>).authorized !== true
    ) {
      return apiError("Perminister denied this action.", 403);
    }
    const decision = result as Record<string, unknown>;
    return {
      organizationId,
      token,
      source,
      ...(typeof decision.subjectId === "string" ? { subjectId: decision.subjectId } : {}),
      ...(typeof decision.servicePrincipalId === "string"
        ? { servicePrincipalId: decision.servicePrincipalId }
        : {}),
    };
  } catch {
    return apiError("Perminister is temporarily unavailable.", 503);
  }
}

export async function authorizeRequest(
  request: Request,
  organizationId: string,
  action: string,
  options: { workerOnly?: boolean } = {},
): Promise<AuthorizedActor | Response> {
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+([^\s]+)$/i.exec(authorization)?.[1];
  if (bearer) {
    if (bearer.length > 4096) return apiError("Invalid authorization token.", 401);
    return authorizeToken(bearer, "api-key", organizationId, action);
  }
  if (options.workerOnly) return apiError("A Perminister API key is required.", 401);

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return apiError("Sign in to continue.", 401);
  const session = await validateSession(token, undefined, organizationId);
  if (!session) return apiError("Your Perminister session has expired. Sign in again.", 401);
  return authorizeToken(token, "session", organizationId, action);
}

export async function authorizeServiceCall(token: string, organizationId: string, action: string) {
  return authorizeToken(token, "session", organizationId, action);
}

function configuredClientHeaders(token: string): HeadersInit | null {
  const config = getPerministerConfig();
  if (!config) return null;
  return sessionHeaders(config, token);
}

export async function consumerRequest(token: string, path: string, init: RequestInit = {}) {
  const config = getPerministerConfig();
  if (!config) throw new Error("Perminister is not configured.");
  const clientHeaders = configuredClientHeaders(token);
  if (!clientHeaders) throw new Error("Perminister is not configured.");
  const headers = new Headers(clientHeaders);
  for (const [key, value] of new Headers(init.headers)) headers.set(key, value);
  const response = await fetch(new URL(path, config.baseUrl), {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(requestTimeout),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      typeof (body as Record<string, unknown>).error === "string"
        ? String((body as Record<string, unknown>).error)
        : "Perminister integration request failed.";
    throw new Error(message);
  }
  return body;
}
