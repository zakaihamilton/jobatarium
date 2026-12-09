import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { WorkerConfig } from "./config";
import { createHandlerRegistry, type LocalArtifact } from "./handlers";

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

type WorkerLogLevel = "info" | "warn" | "error";
type WorkerLogEntry = { timestamp: string; level: WorkerLogLevel; message: string };
const MAX_WORKER_LOG_ENTRIES = 60;
const MAX_WORKER_LOG_MESSAGE_LENGTH = 280;

function redactWorkerMessage(message: string) {
  return message
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}/gi, "$1[REDACTED]")
    .replace(
      /\b((?:[A-Za-z0-9_-]*(?:api[_-]?(?:key|token|secret)|client[_-]?(?:key|secret)|secret[_-]?access[_-]?key|access[_-]?key|secret[_-]?key|password|token)[A-Za-z0-9_-]*)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1[REDACTED]",
    )
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED]")
    .replace(/\b[a-f0-9]{40,}\b/gi, "[REDACTED]")
    .replace(/https?:\/\/[^/\s:@]+:[^/\s@]+@/gi, "https://[REDACTED]@");
}

function redactWorkerLog(message: string) {
  return redactWorkerMessage(message).slice(0, MAX_WORKER_LOG_MESSAGE_LENGTH);
}

function describeError(error: unknown) {
  const details: string[] = [];
  const seen = new Set<object>();
  const pending: unknown[] = [error];

  while (pending.length > 0 && details.length < 4) {
    const current = pending.shift();
    if (typeof current === "string") {
      details.push(`Error: ${current}`);
      continue;
    }
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    const value = current as {
      name?: unknown;
      message?: unknown;
      code?: unknown;
      cause?: unknown;
      errors?: unknown;
    };
    const name = typeof value.name === "string" ? value.name : "Error";
    const message = typeof value.message === "string" ? value.message : "Unknown failure.";
    const code =
      typeof value.code === "string" && /^[a-z0-9_]{1,64}$/i.test(value.code)
        ? ` [${value.code}]`
        : "";
    details.push(`${name}: ${message}${code}`);
    if (value.cause) pending.push(value.cause);
    if (Array.isArray(value.errors)) pending.push(...value.errors.slice(0, 3));
  }

  if (details.length === 0) return "Local handler failed.";
  return details.join("; caused by ");
}

function logHandlerSummary(
  result: Record<string, unknown>,
  log: (level: WorkerLogLevel, message: string) => void,
) {
  const candidate = result.structuredContent;
  const summary =
    typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
      ? (candidate as Record<string, unknown>)
      : result;
  if (typeof summary.status === "string") log("info", `Handler status: ${summary.status}.`);
  if (Array.isArray(summary.steps)) {
    for (const step of summary.steps) {
      if (typeof step !== "object" || step === null || Array.isArray(step)) continue;
      const values = step as Record<string, unknown>;
      if (typeof values.name === "string" && typeof values.status === "string") {
        log("info", `Step ${values.name}: ${values.status}.`);
      }
    }
    return;
  }
  const keys = Object.keys(summary)
    .filter((key) => key !== "sourceKey")
    .slice(0, 8);
  if (keys.length) log("info", `Handler returned fields: ${keys.join(", ")}.`);
}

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

async function downloadArtifacts(
  claim: WorkerJob,
  signal: AbortSignal,
  log: (level: WorkerLogLevel, message: string) => void,
) {
  const directory = await mkdtemp(join(tmpdir(), "jobatarium-"));
  try {
    const artifacts: LocalArtifact[] = [];
    log("info", `Downloading ${claim.inputArtifacts.length} input artifact(s).`);
    for (const artifact of claim.inputArtifacts) {
      if (signal.aborted) throw new Error("Job stop requested.");
      log("info", `Downloading ${artifact.fileName} (${artifact.sizeBytes} bytes).`);
      const response = await fetch(artifact.downloadUrl, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]),
      });
      if (!response.ok || !response.body)
        throw new Error(`Could not download input artifact ${artifact.id}.`);
      const filename = join(directory, artifact.id);
      await pipeline(
        Readable.fromWeb(response.body as never),
        createWriteStream(filename, { flags: "wx" }),
        { signal },
      );
      artifacts.push({
        id: artifact.id,
        fileName: artifact.fileName,
        contentType: artifact.contentType,
        sizeBytes: artifact.sizeBytes,
        path: filename,
      });
      log("info", `Downloaded ${artifact.fileName}.`);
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
      signal: AbortSignal;
      log: (level: WorkerLogLevel, message: string) => void;
    }) => Promise<Record<string, unknown>>
  >,
  claim: WorkerJob,
) {
  const jobId = claim.job.id;
  const apiPath = `/api/worker/jobs/${encodeURIComponent(jobId)}`;
  let files: Awaited<ReturnType<typeof downloadArtifacts>> | null = null;
  let heartbeatBusy = false;
  const abortController = new AbortController();
  const logs: WorkerLogEntry[] = [];
  const log = (level: WorkerLogLevel, message: string) => {
    logs.push({ timestamp: new Date().toISOString(), level, message: redactWorkerLog(message) });
    if (logs.length > MAX_WORKER_LOG_ENTRIES) {
      logs.splice(8, logs.length - MAX_WORKER_LOG_ENTRIES);
    }
    const writer = level === "error" ? process.stderr : process.stdout;
    writer.write(`[worker:${jobId}] ${level}: ${logs.at(-1)?.message ?? ""}\n`);
  };
  const progress = (phase: string) => ({
    phase,
    attempt: claim.job.attemptCount,
    logs,
  });
  const heartbeat = setInterval(() => {
    if (heartbeatBusy) return;
    heartbeatBusy = true;
    void requestJson(config, `${apiPath}/heartbeat`, "POST", {
      leaseToken: claim.leaseToken,
      leaseSeconds: config.leaseSeconds,
      progress: progress("running"),
    })
      .then((response) => {
        if (response?.cancelRequested === true && !abortController.signal.aborted) {
          log("warn", "Stop requested; stopping the active handler.");
          abortController.abort();
        }
      })
      .catch((error) => log("warn", `Heartbeat failed: ${String(error)}`))
      .finally(() => {
        heartbeatBusy = false;
      });
  }, config.heartbeatSeconds * 1000);
  heartbeat.unref();
  try {
    log("info", `Attempt ${claim.job.attemptCount} started for ${claim.job.handler}.`);
    files = await downloadArtifacts(claim, abortController.signal, log);
    const handler = registry.get(claim.job.handler);
    if (!handler) throw new Error(`No local handler is configured for ${claim.job.handler}.`);
    log("info", `Starting handler ${claim.job.handler}.`);
    const result = await handler({
      payload: claim.job.payload,
      artifacts: files.artifacts,
      signal: abortController.signal,
      log,
    });
    if (abortController.signal.aborted) throw new Error("Job stop requested.");
    logHandlerSummary(result, log);
    log("info", "Handler finished; reporting the result.");
    await requestJson(config, `${apiPath}/complete`, "POST", {
      leaseToken: claim.leaseToken,
      result,
      progress: progress("completed"),
    });
    process.stdout.write(`[worker] completed job ${jobId} (${claim.job.handler})\n`);
  } catch (error) {
    const cancelled = abortController.signal.aborted;
    const message = describeError(error);
    log(
      cancelled ? "warn" : "error",
      cancelled ? "Job stopped by request." : `Job failed: ${message}`,
    );
    if (cancelled) {
      await requestJson(config, `${apiPath}/cancel`, "POST", {
        leaseToken: claim.leaseToken,
        progress: progress("cancelled"),
      }).catch((reportError) =>
        process.stderr.write(
          `[worker] could not report cancellation for ${jobId}: ${String(reportError).slice(0, 240)}\n`,
        ),
      );
      process.stdout.write(`[worker] stopped job ${jobId} (${claim.job.handler})\n`);
      return;
    }
    const safeMessage = redactWorkerMessage(message);
    await requestJson(config, `${apiPath}/fail`, "POST", {
      leaseToken: claim.leaseToken,
      errorMessage: safeMessage.slice(0, 4000),
      progress: progress("failed"),
    }).catch((reportError) =>
      process.stderr.write(
        `[worker] could not report failure for ${jobId}: ${String(reportError).slice(0, 240)}\n`,
      ),
    );
    process.stderr.write(`[worker] job ${jobId} failed: ${safeMessage.slice(0, 300)}\n`);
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
