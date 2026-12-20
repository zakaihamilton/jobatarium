import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { DEFAULT_LEASE_SECONDS, DEFAULT_MAX_ATTEMPTS, retryDelayMs } from "./queue-policy";

export type JobState = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type JobSortField =
  | "id"
  | "handler"
  | "sourceKey"
  | "state"
  | "attemptCount"
  | "createdAt"
  | "finishedAt";
export type SortDirection = "asc" | "desc";
export type JobActor = {
  organizationId: string;
  subjectId?: string;
  servicePrincipalId?: string;
};

export type JobRow = {
  id: string;
  organizationId: string;
  handler: string;
  payload: Record<string, unknown>;
  state: JobState;
  result: Record<string, unknown> | null;
  progress: Record<string, unknown> | null;
  errorMessage: string | null;
  cancelRequestedAt: string | null;
  attemptCount: number;
  maxAttempts: number;
  availableAt: string;
  leaseExpiresAt: string | null;
  targetWorkerId: string | null;
  claimedByWorkerId: string | null;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  finishedAt: string | null;
  terminalAt: string | null;
  createdBySubjectId: string | null;
  createdByPrincipalId: string | null;
};

export function getJobSourceKey(payload: Record<string, unknown>) {
  const args = payload.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const sourceKey = (args as Record<string, unknown>).sourceKey;
  return typeof sourceKey === "string" ? sourceKey : null;
}

const jobColumns = `id, organization_id AS "organizationId", handler, payload, state,
  result, progress, error_message AS "errorMessage", cancel_requested_at AS "cancelRequestedAt",
  attempt_count AS "attemptCount",
  max_attempts AS "maxAttempts", available_at AS "availableAt",
  lease_expires_at AS "leaseExpiresAt", target_worker_id AS "targetWorkerId",
  claimed_by_worker_id AS "claimedByWorkerId", created_at AS "createdAt",
  started_at AS "startedAt", updated_at AS "updatedAt", finished_at AS "finishedAt",
  terminal_at AS "terminalAt", created_by_subject_id AS "createdBySubjectId",
  created_by_principal_id AS "createdByPrincipalId"`;

const jobSortColumns: Record<JobSortField, string> = {
  id: "id",
  handler: "handler",
  sourceKey: "payload #>> '{arguments,sourceKey}'",
  state: "state",
  attemptCount: "attempt_count",
  createdAt: "created_at",
  finishedAt: "finished_at",
};

const MAX_STORED_LOG_ENTRIES = 80;
const MAX_STORED_LOG_MESSAGE_LENGTH = 320;

function redactWorkerLogMessage(message: string) {
  return message
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}/gi, "$1[REDACTED]")
    .replace(
      /\b((?:[A-Za-z0-9_-]*(?:api[_-]?(?:key|token|secret)|client[_-]?(?:key|secret)|secret[_-]?access[_-]?key|access[_-]?key|secret[_-]?key|password|token)[A-Za-z0-9_-]*)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1[REDACTED]",
    )
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED]")
    .replace(/\b[a-f0-9]{40,}\b/gi, "[REDACTED]")
    .replace(/https?:\/\/[^/\s:@]+:[^/\s@]+@/gi, "https://[REDACTED]@")
    .slice(0, MAX_STORED_LOG_MESSAGE_LENGTH);
}

function normalizeWorkerProgress(progress: Record<string, unknown>) {
  const normalized = { ...progress };
  if (Array.isArray(progress.logs)) {
    normalized.logs = progress.logs
      .filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" && entry !== null && !Array.isArray(entry),
      )
      .slice(-MAX_STORED_LOG_ENTRIES)
      .map((entry) => {
        const timestamp =
          typeof entry.timestamp === "string" && !Number.isNaN(Date.parse(entry.timestamp))
            ? new Date(entry.timestamp).toISOString()
            : new Date().toISOString();
        const level = ["debug", "info", "warn", "error"].includes(String(entry.level))
          ? String(entry.level)
          : "info";
        return {
          timestamp,
          level,
          message: typeof entry.message === "string" ? redactWorkerLogMessage(entry.message) : "",
        };
      });
  }
  return normalized;
}

async function inTransaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function lockOrganizationQueue(client: PoolClient, organizationId: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 240701))", [
    organizationId,
  ]);
}

/** The caller must hold the organization queue advisory lock for this transaction. */
export async function ensureQueueRunForEnqueue(client: PoolClient, organizationId: string) {
  const active = await client.query<{ id: string | null }>(
    `SELECT queue_run_id AS id FROM jobs
     WHERE organization_id = $1 AND state IN ('queued', 'running')
     ORDER BY (queue_run_id IS NULL), created_at LIMIT 1`,
    [organizationId],
  );
  const activeRunId = active.rows[0]?.id;
  if (activeRunId) return activeRunId;

  if (active.rows.length) {
    const run = await client.query<{ id: string }>(
      `INSERT INTO queue_runs (organization_id) VALUES ($1) RETURNING id`,
      [organizationId],
    );
    const runId = run.rows[0].id;
    await client.query(
      `UPDATE jobs SET queue_run_id = $2
       WHERE organization_id = $1 AND state IN ('queued', 'running') AND queue_run_id IS NULL`,
      [organizationId, runId],
    );
    return runId;
  }

  const run = await client.query<{ id: string }>(
    `INSERT INTO queue_runs (organization_id) VALUES ($1) RETURNING id`,
    [organizationId],
  );
  return run.rows[0].id;
}

async function recordQueueRunCompletion(client: PoolClient, jobId: string, queueRunId: string) {
  await client.query(
    `WITH runtime AS (
       SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (attempt.finished_at - attempt.started_at)) * 1000), 0)::bigint AS execution_ms
       FROM job_attempts AS attempt
       WHERE attempt.job_id = $1 AND attempt.queue_run_id = $2 AND attempt.finished_at IS NOT NULL
     ), previous AS (
       SELECT execution_ms FROM queue_run_job_stats WHERE job_id = $1 AND queue_run_id = $2
     ), upserted AS (
       INSERT INTO queue_run_job_stats (queue_run_id, job_id, execution_ms)
       SELECT $2, $1, runtime.execution_ms FROM runtime
       ON CONFLICT (queue_run_id, job_id)
       DO UPDATE SET execution_ms = EXCLUDED.execution_ms
       RETURNING execution_ms
     )
     UPDATE queue_runs
     SET completed_job_count = completed_job_count + CASE WHEN EXISTS (SELECT 1 FROM previous) THEN 0 ELSE 1 END,
         total_execution_ms = total_execution_ms +
           (SELECT execution_ms FROM upserted) - COALESCE((SELECT execution_ms FROM previous), 0)
     WHERE id = $2`,
    [jobId, queueRunId],
  );
}

export async function listJobs(
  pool: Pool,
  organizationId: string,
  options: {
    state?: JobState;
    limit?: number;
    cursor?: string;
    sort?: JobSortField;
    direction?: SortDirection;
  },
) {
  const limit = Math.max(1, Math.min(100, options.limit ?? 30));
  const values: unknown[] = [organizationId];
  let where = "organization_id = $1";
  if (options.state) {
    values.push(options.state);
    where += ` AND state = $${values.length}`;
  }
  if (options.cursor) {
    values.push(options.cursor);
    where += ` AND created_at < (SELECT created_at FROM jobs WHERE id = $${values.length} AND organization_id = $1)`;
  }
  const sortColumn = options.sort ? jobSortColumns[options.sort] : undefined;
  const sortDirection = options.direction === "asc" ? "ASC" : "DESC";
  const orderBy = sortColumn
    ? `${sortColumn} ${sortDirection} NULLS LAST, id ${sortDirection}`
    : "created_at DESC, id DESC";
  values.push(limit + 1);
  const result = await pool.query<JobRow>(
    `SELECT ${jobColumns} FROM jobs WHERE ${where} ORDER BY ${orderBy} LIMIT $${values.length}`,
    values,
  );
  const hasMore = result.rows.length > limit;
  const rows = hasMore ? result.rows.slice(0, limit) : result.rows;
  return { jobs: rows, nextCursor: hasMore ? (rows.at(-1)?.id ?? null) : null };
}

async function getJob(pool: Pool, organizationId: string, jobId: string) {
  const result = await pool.query<JobRow>(
    `SELECT ${jobColumns} FROM jobs WHERE organization_id = $1 AND id = $2`,
    [organizationId, jobId],
  );
  return result.rows[0] ?? null;
}

export async function getJobDetail(pool: Pool, organizationId: string, jobId: string) {
  const job = await getJob(pool, organizationId, jobId);
  if (!job) return null;
  const [events, attempts, artifacts] = await Promise.all([
    pool.query(
      `SELECT id, event_type AS "eventType", message, details, created_at AS "createdAt"
       FROM job_events WHERE job_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [jobId],
    ),
    pool.query(
      `SELECT id, worker_id AS "workerId", attempt_number AS "attemptNumber", state,
       progress, error_message AS "errorMessage", started_at AS "startedAt", finished_at AS "finishedAt"
       FROM job_attempts WHERE job_id = $1 ORDER BY attempt_number DESC`,
      [jobId],
    ),
    pool.query(
      `SELECT id, direction, state, file_name AS "fileName", content_type AS "contentType",
       size_bytes::int AS "sizeBytes", created_at AS "createdAt", completed_at AS "completedAt"
       FROM artifacts WHERE job_id = $1 AND organization_id = $2 ORDER BY created_at`,
      [jobId, organizationId],
    ),
  ]);
  return { ...job, events: events.rows, attempts: attempts.rows, artifacts: artifacts.rows };
}

export async function getProducerJobDetail(pool: Pool, actor: JobActor, jobId: string) {
  if (!actor.servicePrincipalId) return null;
  const result = await pool.query<JobRow>(
    `SELECT ${jobColumns} FROM jobs
     WHERE organization_id = $1 AND id = $2 AND created_by_principal_id = $3`,
    [actor.organizationId, jobId, actor.servicePrincipalId],
  );
  const job = result.rows[0];
  if (!job) return null;
  const artifacts = await pool.query<{
    id: string;
    state: "uploading" | "ready" | "failed";
    objectKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    createdAt: string;
    completedAt: string | null;
  }>(
    `SELECT id, state, object_key AS "objectKey", file_name AS "fileName",
       content_type AS "contentType", size_bytes::int AS "sizeBytes",
       created_at AS "createdAt", completed_at AS "completedAt"
     FROM artifacts
     WHERE organization_id = $1 AND job_id = $2 AND direction = 'output'
     ORDER BY created_at`,
    [actor.organizationId, jobId],
  );
  return { job, artifacts: artifacts.rows };
}

export async function createJob(
  pool: Pool,
  actor: JobActor,
  input: {
    handler: string;
    payload: Record<string, unknown>;
    targetWorkerId?: string | null;
    artifactIds?: string[];
    idempotencyKey?: string;
  },
) {
  return inTransaction(pool, async (client) => {
    if (input.idempotencyKey) {
      const existing = await client.query<JobRow>(
        `SELECT ${jobColumns} FROM jobs WHERE organization_id = $1 AND idempotency_key = $2`,
        [actor.organizationId, input.idempotencyKey],
      );
      if (existing.rows[0]) return existing.rows[0];
    }
    if (input.targetWorkerId) {
      const worker = await client.query(
        `SELECT 1 FROM workers WHERE id = $1 AND organization_id = $2 AND status = 'active'`,
        [input.targetWorkerId, actor.organizationId],
      );
      if (!worker.rowCount) throw new Error("Target worker was not found or is disabled.");
    }
    await lockOrganizationQueue(client, actor.organizationId);
    const queueRunId = await ensureQueueRunForEnqueue(client, actor.organizationId);
    const inserted = await client.query<JobRow>(
      `INSERT INTO jobs (organization_id, handler, payload, target_worker_id,
       created_by_subject_id, created_by_principal_id, idempotency_key, queue_run_id)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8)
       RETURNING ${jobColumns}`,
      [
        actor.organizationId,
        input.handler,
        JSON.stringify(input.payload),
        input.targetWorkerId ?? null,
        actor.subjectId ?? null,
        actor.servicePrincipalId ?? null,
        input.idempotencyKey ?? null,
        queueRunId,
      ],
    );
    const job = inserted.rows[0];
    const artifactIds = [...new Set(input.artifactIds ?? [])];
    if (artifactIds.length) {
      const attached = await client.query(
        `UPDATE artifacts SET job_id = $1 WHERE organization_id = $2 AND id = ANY($3::uuid[])
         AND direction = 'input' AND state = 'ready' AND job_id IS NULL AND uploaded_by_subject_id = $4 RETURNING id`,
        [
          job.id,
          actor.organizationId,
          artifactIds,
          actor.subjectId ?? (actor.servicePrincipalId ? `sp:${actor.servicePrincipalId}` : null),
        ],
      );
      if (attached.rowCount !== artifactIds.length) {
        throw new Error("One or more input artifacts are unavailable or already attached.");
      }
    }
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'queued', 'Job submitted')`,
      [job.id],
    );
    return job;
  });
}

export async function retryJob(pool: Pool, organizationId: string, jobId: string) {
  return inTransaction(pool, async (client) => {
    await lockOrganizationQueue(client, organizationId);
    const current = await client.query<{ id: string }>(
      `SELECT id FROM jobs WHERE organization_id = $1 AND id = $2 AND state = 'failed' FOR UPDATE`,
      [organizationId, jobId],
    );
    if (!current.rows[0]) return null;
    const queueRunId = await ensureQueueRunForEnqueue(client, organizationId);
    const result = await client.query<JobRow>(
      `UPDATE jobs SET state = 'queued', available_at = now(), error_message = NULL,
         result = NULL, progress = NULL, lease_expires_at = NULL, lease_token_hash = NULL,
         claimed_by_worker_id = NULL, cancel_requested_at = NULL, finished_at = NULL, terminal_at = NULL,
         queue_run_id = $3, max_attempts = max_attempts + $4, updated_at = now()
       WHERE organization_id = $1 AND id = $2
       RETURNING ${jobColumns}`,
      [organizationId, jobId, queueRunId, DEFAULT_MAX_ATTEMPTS],
    );
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'retried', 'Job queued for retry')`,
      [jobId],
    );
    return result.rows[0] ?? null;
  });
}

export async function restartJob(pool: Pool, organizationId: string, jobId: string) {
  return inTransaction(pool, async (client) => {
    await lockOrganizationQueue(client, organizationId);
    const current = await client.query<{ id: string }>(
      `SELECT id FROM jobs WHERE organization_id = $1 AND id = $2
       AND state IN ('succeeded', 'cancelled') FOR UPDATE`,
      [organizationId, jobId],
    );
    if (!current.rows[0]) return null;
    const queueRunId = await ensureQueueRunForEnqueue(client, organizationId);
    const result = await client.query<JobRow>(
      `UPDATE jobs SET state = 'queued', available_at = now(), error_message = NULL,
         result = NULL, progress = NULL, lease_expires_at = NULL, lease_token_hash = NULL,
         claimed_by_worker_id = NULL, cancel_requested_at = NULL, started_at = NULL,
         finished_at = NULL, terminal_at = NULL, queue_run_id = $3,
         max_attempts = max_attempts + $4, updated_at = now()
       WHERE organization_id = $1 AND id = $2
       RETURNING ${jobColumns}`,
      [organizationId, jobId, queueRunId, DEFAULT_MAX_ATTEMPTS],
    );
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'restarted', 'Job restarted as a new run')`,
      [jobId],
    );
    return result.rows[0] ?? null;
  });
}

export async function deleteJob(pool: Pool, organizationId: string, jobId: string) {
  return inTransaction(pool, async (client) => {
    const current = await client.query<{ id: string; state: JobState }>(
      `SELECT id, state FROM jobs WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
      [organizationId, jobId],
    );
    const job = current.rows[0];
    if (!job || !["succeeded", "failed", "cancelled"].includes(job.state)) return false;

    await client.query(
      `INSERT INTO artifact_deletion_queue (object_key, multipart_upload_id)
       SELECT object_key, multipart_upload_id FROM artifacts WHERE job_id = $1
       ON CONFLICT (object_key) DO NOTHING`,
      [jobId],
    );
    await client.query(
      `WITH removed AS (
         DELETE FROM queue_run_job_stats WHERE job_id = $1
         RETURNING queue_run_id, execution_ms
       ), totals AS (
         SELECT queue_run_id, count(*)::int AS completed_count,
           COALESCE(sum(execution_ms), 0)::bigint AS execution_ms
         FROM removed GROUP BY queue_run_id
       )
       UPDATE queue_runs AS run
       SET completed_job_count = GREATEST(0, run.completed_job_count - totals.completed_count),
           total_execution_ms = GREATEST(0, run.total_execution_ms - totals.execution_ms)
       FROM totals WHERE run.id = totals.queue_run_id`,
      [jobId],
    );
    const removed = await client.query(
      `DELETE FROM jobs WHERE organization_id = $1 AND id = $2 RETURNING id`,
      [organizationId, jobId],
    );
    return Boolean(removed.rowCount);
  });
}

export async function requestJobStop(pool: Pool, organizationId: string, jobId: string) {
  return inTransaction(pool, async (client) => {
    const current = await client.query<JobRow>(
      `SELECT ${jobColumns} FROM jobs WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
      [organizationId, jobId],
    );
    const job = current.rows[0];
    if (!job || !["queued", "running"].includes(job.state)) return null;

    if (job.state === "queued") {
      const stopped = await client.query<JobRow>(
        `UPDATE jobs SET state = 'cancelled', cancel_requested_at = now(),
           lease_expires_at = NULL, lease_token_hash = NULL, claimed_by_worker_id = NULL,
           error_message = NULL, finished_at = now(), terminal_at = now(), updated_at = now()
         WHERE organization_id = $1 AND id = $2 RETURNING ${jobColumns}`,
        [organizationId, jobId],
      );
      await client.query(
        `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'cancelled', 'Job stopped before it started')`,
        [jobId],
      );
      return stopped.rows[0] ?? null;
    }

    const requested = await client.query<JobRow>(
      `UPDATE jobs SET cancel_requested_at = COALESCE(cancel_requested_at, now()), updated_at = now()
       WHERE organization_id = $1 AND id = $2 RETURNING ${jobColumns}`,
      [organizationId, jobId],
    );
    if (!job.cancelRequestedAt) {
      await client.query(
        `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'stop_requested', 'Stop requested for running job')`,
        [jobId],
      );
    }
    return requested.rows[0] ?? null;
  });
}

export async function workerForActor(pool: Pool, actor: JobActor) {
  if (!actor.servicePrincipalId) return null;
  const result = await pool.query(
    `SELECT id, organization_id AS "organizationId", service_principal_id AS "servicePrincipalId",
      name, status, capabilities, last_seen_at AS "lastSeenAt"
     FROM workers WHERE organization_id = $1 AND service_principal_id = $2
       AND status IN ('active', 'paused')`,
    [actor.organizationId, actor.servicePrincipalId],
  );
  return result.rows[0] ?? null;
}

export async function claimJob(
  pool: Pool,
  actor: JobActor,
  workerId: string,
  requestedLeaseSeconds = DEFAULT_LEASE_SECONDS,
) {
  const leaseSeconds = Math.max(15, Math.min(300, Math.trunc(requestedLeaseSeconds)));
  const leaseToken = randomBytes(32).toString("base64url");
  const leaseTokenHash = createHash("sha256").update(leaseToken).digest("hex");
  return inTransaction(pool, async (client) => {
    const expired = await client.query<{
      id: string;
      attemptCount: number;
      maxAttempts: number;
      cancelRequestedAt: string | null;
      queueRunId: string | null;
    }>(
      `UPDATE jobs SET state = CASE
           WHEN cancel_requested_at IS NOT NULL THEN 'cancelled'
           WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'queued' END,
         available_at = CASE WHEN cancel_requested_at IS NOT NULL OR attempt_count >= max_attempts THEN available_at
           ELSE now() + LEAST(300000, 5000 * power(2, GREATEST(0, attempt_count - 1)))::double precision * interval '1 millisecond' END,
         error_message = CASE WHEN cancel_requested_at IS NOT NULL THEN NULL ELSE 'Worker lease expired.' END,
         lease_expires_at = NULL, lease_token_hash = NULL,
         claimed_by_worker_id = NULL, updated_at = now(),
         terminal_at = CASE WHEN cancel_requested_at IS NOT NULL OR attempt_count >= max_attempts THEN now() ELSE NULL END,
         finished_at = CASE WHEN cancel_requested_at IS NOT NULL OR attempt_count >= max_attempts THEN now() ELSE NULL END
       WHERE organization_id = $1 AND state = 'running' AND lease_expires_at < now()
       RETURNING id, attempt_count AS "attemptCount", max_attempts AS "maxAttempts",
         cancel_requested_at AS "cancelRequestedAt", queue_run_id AS "queueRunId"`,
      [actor.organizationId],
    );
    for (const row of expired.rows) {
      const cancelled = Boolean(row.cancelRequestedAt);
      const terminal = cancelled || row.attemptCount >= row.maxAttempts;
      await client.query(
        `UPDATE job_attempts SET state = $2, error_message = $3, finished_at = now()
         WHERE job_id = $1 AND state = 'running'`,
        [
          row.id,
          cancelled ? "cancelled" : "lease_expired",
          cancelled ? null : "Worker lease expired.",
        ],
      );
      if (terminal && row.queueRunId) {
        await recordQueueRunCompletion(client, row.id, row.queueRunId);
      }
      await client.query(
        `INSERT INTO job_events (job_id, event_type, message, details)
         VALUES ($1, $2, $3, jsonb_build_object('retrying', $4::boolean))`,
        [
          row.id,
          cancelled ? "cancelled" : "lease_expired",
          cancelled ? "Job stopped after the worker lease expired" : "Worker lease expired",
          !cancelled && row.attemptCount < row.maxAttempts,
        ],
      );
    }
    const workerStatus = await client.query<{ status: string }>(
      `SELECT status FROM workers WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
      [workerId, actor.organizationId],
    );
    if (workerStatus.rows[0]?.status !== "active") {
      if (workerStatus.rows[0]) {
        await client.query(
          `UPDATE workers SET last_seen_at = now(), updated_at = now() WHERE id = $1`,
          [workerId],
        );
      }
      return null;
    }

    const selected = await client.query<{ id: string; queueRunId: string | null }>(
      `SELECT j.id, j.queue_run_id AS "queueRunId"
       FROM jobs j JOIN workers w ON w.id = $2 AND w.organization_id = j.organization_id
       WHERE j.organization_id = $1 AND w.status = 'active' AND j.state = 'queued'
         AND j.available_at <= now() AND j.attempt_count < j.max_attempts
         AND (j.target_worker_id IS NULL OR j.target_worker_id = w.id)
         AND (w.capabilities ? j.handler OR w.capabilities ? '*')
       ORDER BY j.available_at, j.created_at FOR UPDATE OF j SKIP LOCKED LIMIT 1`,
      [actor.organizationId, workerId],
    );
    if (!selected.rows[0]) {
      await client.query(
        `UPDATE workers SET last_seen_at = now(), updated_at = now() WHERE id = $1`,
        [workerId],
      );
      return null;
    }
    const claimed = await client.query<JobRow>(
      `UPDATE jobs SET state = 'running', attempt_count = attempt_count + 1, started_at = COALESCE(started_at, now()),
        lease_expires_at = now() + ($2::int * interval '1 second'), lease_token_hash = $3,
        claimed_by_worker_id = $4, progress = NULL, cancel_requested_at = NULL, updated_at = now()
       WHERE id = $1 RETURNING ${jobColumns}`,
      [selected.rows[0].id, leaseSeconds, leaseTokenHash, workerId],
    );
    const job = claimed.rows[0];
    await client.query(
      `INSERT INTO job_attempts (job_id, worker_id, attempt_number, queue_run_id)
       VALUES ($1, $2, $3, $4)`,
      [job.id, workerId, job.attemptCount, selected.rows[0].queueRunId],
    );
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message, details) VALUES ($1, 'claimed', 'Job claimed by worker', jsonb_build_object('workerId', $2::uuid, 'attempt', $3::integer))`,
      [job.id, workerId, job.attemptCount],
    );
    await client.query(
      `UPDATE workers SET last_seen_at = now(), updated_at = now() WHERE id = $1`,
      [workerId],
    );
    const inputArtifacts = await client.query(
      `SELECT id, file_name AS "fileName", content_type AS "contentType", size_bytes::int AS "sizeBytes"
       FROM artifacts WHERE job_id = $1 AND organization_id = $2 AND direction = 'input' AND state = 'ready'`,
      [job.id, actor.organizationId],
    );
    return { job, leaseToken, leaseSeconds, inputArtifacts: inputArtifacts.rows };
  });
}

async function lockLeasedJob(
  client: PoolClient,
  organizationId: string,
  jobId: string,
  workerId: string,
  leaseToken: string,
) {
  const hash = createHash("sha256").update(leaseToken).digest("hex");
  const result = await client.query<{
    id: string;
    attemptCount: number;
    maxAttempts: number;
    cancelRequestedAt: string | null;
    queueRunId: string | null;
  }>(
    `SELECT id, attempt_count AS "attemptCount", max_attempts AS "maxAttempts",
       cancel_requested_at AS "cancelRequestedAt", queue_run_id AS "queueRunId"
       FROM jobs WHERE id = $1 AND organization_id = $2
       AND state = 'running' AND claimed_by_worker_id = $3 AND lease_expires_at > now() AND lease_token_hash = $4
       FOR UPDATE`,
    [jobId, organizationId, workerId, hash],
  );
  return result.rows[0] ?? null;
}

export async function hasValidLease(
  pool: Pool,
  input: {
    organizationId: string;
    jobId: string;
    workerId: string;
    leaseToken: string;
  },
) {
  const hash = createHash("sha256").update(input.leaseToken).digest("hex");
  const result = await pool.query(
    `SELECT 1 FROM jobs WHERE id = $1 AND organization_id = $2 AND state = 'running'
     AND claimed_by_worker_id = $3 AND lease_expires_at > now() AND lease_token_hash = $4`,
    [input.jobId, input.organizationId, input.workerId, hash],
  );
  return Boolean(result.rowCount);
}

export async function reportProgress(
  pool: Pool,
  organizationId: string,
  jobId: string,
  workerId: string,
  leaseToken: string,
  progress: Record<string, unknown>,
  leaseSeconds = DEFAULT_LEASE_SECONDS,
) {
  return inTransaction(pool, async (client) => {
    const job = await lockLeasedJob(client, organizationId, jobId, workerId, leaseToken);
    if (!job) return false;
    const safeLeaseSeconds = Math.max(15, Math.min(300, Math.trunc(leaseSeconds)));
    const safeProgress = normalizeWorkerProgress(progress);
    await client.query(
      `UPDATE jobs SET progress = $2::jsonb, lease_expires_at = now() + ($3::int * interval '1 second'), updated_at = now() WHERE id = $1`,
      [jobId, JSON.stringify(safeProgress), safeLeaseSeconds],
    );
    await client.query(
      `UPDATE job_attempts SET progress = $2::jsonb WHERE job_id = $1 AND attempt_number = $3`,
      [jobId, JSON.stringify(safeProgress), job.attemptCount],
    );
    return { cancelRequested: Boolean(job.cancelRequestedAt) };
  });
}

export async function finishJob(
  pool: Pool,
  input: {
    organizationId: string;
    jobId: string;
    workerId: string;
    leaseToken: string;
    state: "succeeded" | "failed" | "cancelled";
    result?: Record<string, unknown>;
    errorMessage?: string;
    progress?: Record<string, unknown>;
    outputArtifactIds?: string[];
    retryBaseMs?: number;
  },
) {
  return inTransaction(pool, async (client) => {
    const job = await lockLeasedJob(
      client,
      input.organizationId,
      input.jobId,
      input.workerId,
      input.leaseToken,
    );
    if (!job) return null;
    const state = job.cancelRequestedAt ? "cancelled" : input.state;
    const canRetry = state === "failed" && Number(job.attemptCount) < Number(job.maxAttempts);
    const delay = retryDelayMs(Number(job.attemptCount), input.retryBaseMs);
    const queued = canRetry;
    const nextState: JobState = state === "failed" && queued ? "queued" : state;
    const resultValue =
      state === "cancelled"
        ? { cancelled: true, message: "Job stopped by request." }
        : (input.result ?? null);
    const errorMessage = state === "failed" ? (input.errorMessage ?? null) : null;
    const safeProgress = input.progress ? normalizeWorkerProgress(input.progress) : null;
    const result = await client.query<JobRow>(
      `UPDATE jobs SET state = $2, result = $3::jsonb, error_message = $4,
        progress = COALESCE($5::jsonb, progress),
        available_at = CASE WHEN $6 THEN now() + ($7::int * interval '1 millisecond') ELSE available_at END,
        lease_expires_at = NULL, lease_token_hash = NULL, claimed_by_worker_id = NULL,
        finished_at = CASE WHEN $6 THEN NULL ELSE now() END,
        terminal_at = CASE WHEN $6 THEN NULL ELSE now() END, updated_at = now()
       WHERE id = $1 RETURNING ${jobColumns}`,
      [
        input.jobId,
        nextState,
        JSON.stringify(resultValue),
        errorMessage,
        safeProgress ? JSON.stringify(safeProgress) : null,
        queued,
        delay,
      ],
    );
    const attemptState = state;
    await client.query(
      `UPDATE job_attempts SET state = $3, error_message = $4,
         progress = COALESCE($5::jsonb, progress), finished_at = now()
       WHERE job_id = $1 AND attempt_number = $2`,
      [
        input.jobId,
        job.attemptCount,
        attemptState,
        errorMessage,
        safeProgress ? JSON.stringify(safeProgress) : null,
      ],
    );
    if (!queued && job.queueRunId) {
      await recordQueueRunCompletion(client, input.jobId, job.queueRunId);
    }
    const outputIds = [...new Set(input.outputArtifactIds ?? [])];
    if (outputIds.length && state === "succeeded") {
      const attached = await client.query(
        `UPDATE artifacts SET uploaded_by_worker_id = $2
         WHERE organization_id = $3 AND id = ANY($4::uuid[]) AND direction = 'output'
           AND state = 'ready' AND job_id = $1 RETURNING id`,
        [input.jobId, input.workerId, input.organizationId, outputIds],
      );
      if (attached.rowCount !== outputIds.length)
        throw new Error("One or more output artifacts are unavailable.");
    }
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message, details) VALUES ($1, $2, $3, jsonb_build_object('retrying', $4::boolean))`,
      [
        input.jobId,
        state,
        state === "succeeded"
          ? "Job completed"
          : state === "cancelled"
            ? "Job stopped"
            : (errorMessage?.slice(0, 500) ?? "Job failed"),
        queued,
      ],
    );
    return { ...result.rows[0], retrying: queued };
  });
}

export async function createWorker(
  pool: Pool,
  input: {
    organizationId: string;
    servicePrincipalId: string;
    apiKeyId: string;
    name: string;
    capabilities: string[];
  },
) {
  const result = await pool.query(
    `INSERT INTO workers (organization_id, service_principal_id, api_key_id, name, capabilities)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id, name, status, capabilities, last_seen_at AS "lastSeenAt", created_at AS "createdAt"`,
    [
      input.organizationId,
      input.servicePrincipalId,
      input.apiKeyId,
      input.name,
      JSON.stringify(input.capabilities),
    ],
  );
  return result.rows[0];
}

export async function listWorkers(pool: Pool, organizationId: string) {
  const result = await pool.query(
    `SELECT id, name, status, capabilities, last_seen_at AS "lastSeenAt", created_at AS "createdAt"
     FROM workers WHERE organization_id = $1 ORDER BY created_at DESC`,
    [organizationId],
  );
  return result.rows;
}

export async function setWorkerStatus(
  pool: Pool,
  organizationId: string,
  workerId: string,
  action: "pause" | "resume",
) {
  const currentStatus = action === "pause" ? "active" : "paused";
  const nextStatus = action === "pause" ? "paused" : "active";
  const result = await pool.query(
    `UPDATE workers SET status = $4, updated_at = now()
     WHERE organization_id = $1 AND id = $2 AND status = $3
     RETURNING id, name, status, capabilities, last_seen_at AS "lastSeenAt"`,
    [organizationId, workerId, currentStatus, nextStatus],
  );
  return result.rows[0] ?? null;
}

export async function disableWorker(pool: Pool, organizationId: string, workerId: string) {
  const result = await pool.query(
    `WITH worker_to_disable AS (
       SELECT id, service_principal_id, status AS previous_status
       FROM workers
       WHERE organization_id = $1 AND id = $2 AND status IN ('active', 'paused')
       FOR UPDATE
     )
     UPDATE workers AS worker SET status = 'disabled', updated_at = now()
     FROM worker_to_disable AS previous
     WHERE worker.id = previous.id
     RETURNING worker.service_principal_id AS "servicePrincipalId",
       previous.previous_status AS "previousStatus"`,
    [organizationId, workerId],
  );
  return result.rows[0] ?? null;
}

export async function mayRetryJob(pool: Pool, actor: JobActor, jobId: string, isAdmin: boolean) {
  const job = await getJob(pool, actor.organizationId, jobId);
  if (!job) return { job: null, allowed: false };
  const owner = actor.subjectId
    ? job.createdBySubjectId === actor.subjectId
    : Boolean(actor.servicePrincipalId) && job.createdByPrincipalId === actor.servicePrincipalId;
  return { job, allowed: isAdmin || owner };
}
