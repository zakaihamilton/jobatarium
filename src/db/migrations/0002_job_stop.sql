ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancel_requested_at timestamptz;

ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_state_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_state_check
  CHECK (state IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'));
