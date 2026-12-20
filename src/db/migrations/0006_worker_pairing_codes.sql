CREATE TABLE IF NOT EXISTS worker_pairing_codes (
  code_hash char(64) PRIMARY KEY,
  organization_id uuid NOT NULL,
  worker_id uuid NOT NULL UNIQUE REFERENCES workers(id) ON DELETE CASCADE,
  token_ciphertext bytea NOT NULL,
  token_nonce bytea NOT NULL CHECK (octet_length(token_nonce) = 12),
  token_auth_tag bytea NOT NULL CHECK (octet_length(token_auth_tag) = 16),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_pairing_codes_expiry_idx ON worker_pairing_codes (expires_at);
