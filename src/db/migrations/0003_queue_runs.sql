CREATE TABLE IF NOT EXISTS queue_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_job_count integer NOT NULL DEFAULT 0,
  total_execution_ms bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS queue_runs_organization_started_idx
  ON queue_runs (organization_id, started_at DESC);

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS queue_run_id uuid REFERENCES queue_runs(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS jobs_queue_run_idx ON jobs (queue_run_id);
ALTER TABLE job_attempts ADD COLUMN IF NOT EXISTS queue_run_id uuid REFERENCES queue_runs(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS job_attempts_queue_run_idx ON job_attempts (queue_run_id);

-- Preserve the active queue as one run when this migration is applied.
INSERT INTO queue_runs (organization_id, started_at)
SELECT organization_id, MIN(created_at)
FROM jobs
WHERE state IN ('queued', 'running')
GROUP BY organization_id;

UPDATE jobs AS job
SET queue_run_id = run.id
FROM queue_runs AS run
WHERE job.organization_id = run.organization_id
  AND job.state IN ('queued', 'running')
  AND job.queue_run_id IS NULL;

UPDATE job_attempts AS attempt
SET queue_run_id = job.queue_run_id
FROM jobs AS job
WHERE attempt.job_id = job.id
  AND job.queue_run_id IS NOT NULL
  AND attempt.state = 'running'
  AND attempt.queue_run_id IS NULL;
