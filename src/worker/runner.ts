import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHandlerRegistry, type LocalArtifact } from "./handlers";
import type { WorkerConfig } from "./config";

type WorkerJob = {
  job: { id: string; handler: string; payload: Record<string, unknown>; attemptCount: number };
  leaseToken: string;
  leaseSeconds: number;
  inputArtifacts: Array<{
    id: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    downloadUrl: string;
  }>;
};

function apiEndpoint(config: WorkerConfig, path: string) {
  return new URL(path, config.apiUrl.endsWith("/") ? config.apiUrl : `${config.apiUrl}/`);
}

async function requestJson(
  config: WorkerConfig,
  path: string,
  method: string,
  body?: Record<string, unknown>,
) {
  const response = await fetch(apiEndpoint(config, path), {
    method,
    headers: {
      Authorization: `Bearer ${config.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify({ organizationId: config.organizationId, ...body }) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* Report only short, safe errors below. */
  }
  if (!response.ok) {
    const error =
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as Record<string, unknown>).error === "string"
        ? String((parsed as Record<string, unknown>).error).slice(0, 300)
        : `HTTP ${response.status}`;
    throw new Error(`Jobatarium API request failed (${error}).`);
  }
  return parsed as Record<string, unknown> | null;
}

async function downloadArtifacts(claim: WorkerJob) {
  const directory = await mkdtemp(join(tmpdir(), "jobatarium-"));
  try {
    const artifacts: LocalArtifact[] = [];
    for (const artifact of claim.inputArtifacts) {
      const response = await fetch(artifact.downloadUrl, {
        signal: AbortSignal.timeout(30 * 60_000),
      });
      if (!response.ok || !response.body)
        throw new Error(`Could not download input artifact ${artifact.id}.`);
      const filename = join(directory, artifact.id);
      await pipeline(
        Readable.fromWeb(response.body as never),
        createWriteStream(filename, { flags: "wx" }),
      );
      artifacts.push({
        id: artifact.id,
        fileName: artifact.fileName,
        contentType: artifact.contentType,
        sizeBytes: artifact.sizeBytes,
        path: filename,
      });
    }
    return { directory, artifacts };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

async function runOne(
  config: WorkerConfig,
  registry: Map<
    string,
    (context: {
      payload: Record<string, unknown>;
      artifacts: LocalArtifact[];
    }) => Promise<Record<string, unknown>>
  >,
  claim: WorkerJob,
) {
  const jobId = claim.job.id;
  const apiPath = `/api/worker/jobs/${encodeURIComponent(jobId)}`;
  let files: Awaited<ReturnType<typeof downloadArtifacts>> | null = null;
  let heartbeatBusy = false;
  const heartbeat = setInterval(() => {
    if (heartbeatBusy) return;
    heartbeatBusy = true;
    void requestJson(config, `${apiPath}/heartbeat`, "POST", {
      leaseToken: claim.leaseToken,
      leaseSeconds: config.leaseSeconds,
      progress: { phase: "running", attempt: claim.job.attemptCount },
    })
      .catch((error) =>
        process.stderr.write(
          `[worker] heartbeat for ${jobId} failed: ${String(error).slice(0, 240)}\n`,
        ),
      )
      .finally(() => {
        heartbeatBusy = false;
      });
  }, config.heartbeatSeconds * 1000);
  heartbeat.unref();
  try {
    files = await downloadArtifacts(claim);
    const handler = registry.get(claim.job.handler);
    if (!handler) throw new Error(`No local handler is configured for ${claim.job.handler}.`);
    const result = await handler({ payload: claim.job.payload, artifacts: files.artifacts });
    await requestJson(config, `${apiPath}/complete`, "POST", {
      leaseToken: claim.leaseToken,
      result,
    });
    process.stdout.write(`[worker] completed job ${jobId} (${claim.job.handler})\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Local handler failed.";
    await requestJson(config, `${apiPath}/fail`, "POST", {
      leaseToken: claim.leaseToken,
      errorMessage: message.slice(0, 4000),
    }).catch((reportError) =>
      process.stderr.write(
        `[worker] could not report failure for ${jobId}: ${String(reportError).slice(0, 240)}\n`,
      ),
    );
    process.stderr.write(`[worker] job ${jobId} failed: ${message.slice(0, 300)}\n`);
  } finally {
    clearInterval(heartbeat);
    if (files) await rm(files.directory, { recursive: true, force: true });
  }
}

export async function runWorker(config: WorkerConfig) {
  const registry = createHandlerRegistry(config.handlers);
  let stopping = false;
  const active = new Set<Promise<void>>();
  const stop = () => {
    stopping = true;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.stdout.write(
    `[worker] connected to ${new URL(config.apiUrl).origin}; concurrency ${config.concurrency}\n`,
  );
  await requestJson(config, "/api/worker/heartbeat", "POST", {});
  try {
    while (!stopping) {
      while (!stopping && active.size < config.concurrency) {
        const claimValue = await requestJson(config, "/api/worker/jobs/claim", "POST", {
          leaseSeconds: config.leaseSeconds,
        });
        const claim = claimValue as unknown as WorkerJob | null;
        if (!claim?.job) break;
        let tracked: Promise<void>;
        tracked = runOne(config, registry, claim).finally(() => active.delete(tracked));
        active.add(tracked);
      }
      if (active.size === 0)
        await new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs));
      else
        await Promise.race([
          Promise.race(active),
          new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs)),
        ]);
      if (stopping) break;
      if (active.size < config.concurrency) {
        await requestJson(config, "/api/worker/heartbeat", "POST", {}).catch((error) => {
          process.stderr.write(`[worker] heartbeat failed: ${String(error).slice(0, 240)}\n`);
        });
      }
    }
  } finally {
    process.stdout.write("[worker] stopping; waiting for running jobs to report\n");
    await Promise.allSettled(active);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
