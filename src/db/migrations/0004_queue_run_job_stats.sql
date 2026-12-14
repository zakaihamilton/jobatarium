CREATE TABLE IF NOT EXISTS queue_run_job_stats (
  queue_run_id uuid NOT NULL REFERENCES queue_runs(id) ON DELETE CASCADE,
  job_id uuid NOT NULL,
  execution_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (queue_run_id, job_id)
);

-- Seed one sample per job and queue run, including a job retried after a terminal result.
INSERT INTO queue_run_job_stats (queue_run_id, job_id, execution_ms)
SELECT job.queue_run_id, job.id,
  COALESCE(SUM(EXTRACT(EPOCH FROM (attempt.finished_at - attempt.started_at)) * 1000), 0)::bigint
FROM jobs AS job
JOIN queue_runs AS run ON run.id = job.queue_run_id
JOIN job_attempts AS attempt
  ON attempt.job_id = job.id AND attempt.queue_run_id = job.queue_run_id AND attempt.finished_at IS NOT NULL
WHERE job.queue_run_id IS NOT NULL
  AND (
    (job.state IN ('succeeded', 'failed', 'cancelled') AND job.terminal_at IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM job_events AS event
      WHERE event.job_id = job.id
        AND event.created_at >= run.started_at
        AND (
          event.event_type IN ('succeeded', 'cancelled')
          OR (event.event_type = 'failed' AND event.details ->> 'retrying' = 'false')
          OR (event.event_type = 'lease_expired' AND event.details ->> 'retrying' = 'false')
        )
    )
  )
GROUP BY job.queue_run_id, job.id
ON CONFLICT (queue_run_id, job_id) DO NOTHING;

UPDATE queue_runs SET completed_job_count = 0, total_execution_ms = 0;

UPDATE queue_runs AS run
SET completed_job_count = stats.completed_job_count,
    total_execution_ms = stats.total_execution_ms
FROM (
  SELECT queue_run_id, count(*)::int AS completed_job_count,
    COALESCE(sum(execution_ms), 0)::bigint AS total_execution_ms
  FROM queue_run_job_stats
  GROUP BY queue_run_id
) AS stats
WHERE stats.queue_run_id = run.id;
