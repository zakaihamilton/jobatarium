import "server-only";

import type { Pool } from "pg";
import type { JobState } from "./jobs";

export type QueueOverviewJob = {
  id: string;
  handler: string;
  state: Extract<JobState, "queued" | "running">;
  progress: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  currentAttemptStartedAt: string | null;
  workerName: string | null;
};

export async function getQueueOverview(pool: Pool, organizationId: string) {
  const [summary, activeJobs] = await Promise.all([
    pool.query<{
      queueRunId: string | null;
      queueRunStartedAt: string | null;
      averageExecutionMs: number | null;
      completedJobs: number;
      queuedJobs: number;
      runningJobs: number;
      succeededJobs: number;
      failedJobs: number;
    }>(
      `WITH latest_run AS (
         SELECT id, started_at, completed_job_count, total_execution_ms
         FROM queue_runs
         WHERE organization_id = $1
         ORDER BY started_at DESC, id DESC
         LIMIT 1
       )
       SELECT (SELECT id FROM latest_run) AS "queueRunId",
         (SELECT started_at::text FROM latest_run) AS "queueRunStartedAt",
         (SELECT CASE WHEN completed_job_count > 0
           THEN total_execution_ms::float8 / completed_job_count ELSE NULL END FROM latest_run) AS "averageExecutionMs",
         COALESCE((SELECT completed_job_count FROM latest_run), 0)::int AS "completedJobs",
         (SELECT count(*)::int FROM jobs WHERE organization_id = $1 AND state = 'queued') AS "queuedJobs",
         (SELECT count(*)::int FROM jobs WHERE organization_id = $1 AND state = 'running') AS "runningJobs",
         (SELECT count(*)::int FROM jobs WHERE organization_id = $1 AND state = 'succeeded') AS "succeededJobs",
         (SELECT count(*)::int FROM jobs WHERE organization_id = $1 AND state = 'failed') AS "failedJobs"`,
      [organizationId],
    ),
    pool.query<QueueOverviewJob>(
      `SELECT job.id, job.handler, job.state, job.progress,
         job.created_at::text AS "createdAt", job.updated_at::text AS "updatedAt",
         job.started_at::text AS "startedAt",
         CASE WHEN job.state = 'running' THEN attempt.started_at::text ELSE NULL END AS "currentAttemptStartedAt",
         worker.name AS "workerName"
       FROM jobs AS job
       LEFT JOIN workers AS worker ON worker.id = job.claimed_by_worker_id
       LEFT JOIN job_attempts AS attempt
         ON attempt.job_id = job.id AND attempt.attempt_number = job.attempt_count
       WHERE job.organization_id = $1 AND job.state IN ('queued', 'running')
       ORDER BY CASE WHEN job.state = 'running' THEN 0 ELSE 1 END, job.created_at
       LIMIT 20`,
      [organizationId],
    ),
  ]);

  const metrics = summary.rows[0];
  return {
    queueRunId: metrics?.queueRunId ?? null,
    queueRunStartedAt: metrics?.queueRunStartedAt ?? null,
    averageExecutionMs: metrics?.averageExecutionMs ?? null,
    completedJobs: metrics?.completedJobs ?? 0,
    queuedJobs: metrics?.queuedJobs ?? 0,
    runningJobs: metrics?.runningJobs ?? 0,
    succeededJobs: metrics?.succeededJobs ?? 0,
    failedJobs: metrics?.failedJobs ?? 0,
    jobs: activeJobs.rows,
  };
}
