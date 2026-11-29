CREATE TABLE IF NOT EXISTS workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  service_principal_id varchar(128) NOT NULL UNIQUE,
  api_key_id varchar(128),
  name varchar(120) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workers_organization_idx ON workers (organization_id);

CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  target_worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  created_by_subject_id varchar(128),
  created_by_principal_id varchar(128),
  handler varchar(128) NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  state varchar(24) NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
  result jsonb,
  progress jsonb,
  error_message text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10000),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_expires_at timestamptz,
  lease_token_hash varchar(64),
  claimed_by_worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  terminal_at timestamptz,
  idempotency_key varchar(128)
);
CREATE INDEX IF NOT EXISTS jobs_org_state_available_idx ON jobs (organization_id, state, available_at);
CREATE INDEX IF NOT EXISTS jobs_org_created_idx ON jobs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_target_state_idx ON jobs (target_worker_id, state);
CREATE INDEX IF NOT EXISTS jobs_lease_expiry_idx ON jobs (lease_expires_at) WHERE state = 'running';
CREATE UNIQUE INDEX IF NOT EXISTS jobs_idempotency_unique ON jobs (organization_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS job_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  attempt_number integer NOT NULL,
  state varchar(24) NOT NULL DEFAULT 'running',
  progress jsonb,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (job_id, attempt_number)
);
CREATE INDEX IF NOT EXISTS job_attempts_job_idx ON job_attempts (job_id, attempt_number);
CREATE INDEX IF NOT EXISTS job_attempts_worker_idx ON job_attempts (worker_id, started_at DESC);

CREATE TABLE IF NOT EXISTS artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  job_id uuid REFERENCES jobs(id) ON DELETE CASCADE,
  direction varchar(16) NOT NULL CHECK (direction IN ('input', 'output')),
  state varchar(24) NOT NULL DEFAULT 'uploading' CHECK (state IN ('uploading', 'ready', 'failed')),
  object_key text NOT NULL UNIQUE,
  multipart_upload_id text,
  file_name varchar(255) NOT NULL,
  content_type varchar(255) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 1073741824),
  checksum_sha256 varchar(64),
  uploaded_by_subject_id varchar(128),
  uploaded_by_worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  upload_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS artifacts_org_job_idx ON artifacts (organization_id, job_id);
CREATE INDEX IF NOT EXISTS artifacts_upload_expiry_idx ON artifacts (upload_expires_at) WHERE state = 'uploading';

CREATE TABLE IF NOT EXISTS organization_settings (
  organization_id uuid PRIMARY KEY,
  retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 7 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS artifact_deletion_queue (
  object_key text PRIMARY KEY,
  multipart_upload_id text,
  queued_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  last_error text
);
CREATE INDEX IF NOT EXISTS artifact_deletion_queue_queued_idx ON artifact_deletion_queue (queued_at);

CREATE TABLE IF NOT EXISTS job_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  event_type varchar(48) NOT NULL,
  message varchar(512),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_events_job_created_idx ON job_events (job_id, created_at);
