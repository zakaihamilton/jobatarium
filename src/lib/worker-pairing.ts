import "server-only";

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";

const CODE_LIFETIME_SECONDS = 5 * 60;
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function encryptionKey() {
  const secret = process.env.PERMINISTER_APP_CLIENT_SECRET?.trim();
  if (!secret) throw new Error("Worker pairing is not configured.");
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from("jobatarium-worker-pairing-v1", "utf8"),
      Buffer.from("worker-api-key-encryption", "utf8"),
      32,
    ),
  );
}

function encryptToken(token: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return { ciphertext, nonce, authTag: cipher.getAuthTag() };
}

function decryptToken(value: { ciphertext: Buffer; nonce: Buffer; authTag: Buffer }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), value.nonce);
  decipher.setAuthTag(value.authTag);
  return Buffer.concat([decipher.update(value.ciphertext), decipher.final()]).toString("utf8");
}

function preparePairingToken(token: string) {
  const code = randomBytes(32).toString("base64url");
  return {
    code,
    codeHash: createHash("sha256").update(code, "utf8").digest("hex"),
    encrypted: encryptToken(token),
  };
}

async function storePairingCode(
  client: PoolClient,
  organizationId: string,
  workerId: string,
  pairing: ReturnType<typeof preparePairingToken>,
) {
  await client.query("DELETE FROM worker_pairing_codes WHERE expires_at <= now()");
  await client.query("DELETE FROM worker_pairing_codes WHERE worker_id = $1", [workerId]);
  await client.query(
    `INSERT INTO worker_pairing_codes
       (code_hash, organization_id, worker_id, token_ciphertext, token_nonce, token_auth_tag, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7::int * interval '1 second'))`,
    [
      pairing.codeHash,
      organizationId,
      workerId,
      pairing.encrypted.ciphertext,
      pairing.encrypted.nonce,
      pairing.encrypted.authTag,
      CODE_LIFETIME_SECONDS,
    ],
  );
}

export async function createWorkerPairingCode(
  pool: Pool,
  organizationId: string,
  workerId: string,
  token: string,
) {
  const pairing = preparePairingToken(token);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const worker = await client.query(
      `SELECT id FROM workers
       WHERE id = $1 AND organization_id = $2 AND status IN ('active', 'paused')
       FOR UPDATE`,
      [workerId, organizationId],
    );
    if (!worker.rowCount) throw new Error("Worker is not available for pairing.");
    await storePairingCode(client, organizationId, workerId, pairing);
    await client.query("COMMIT");
    return pairing.code;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function rotateWorkerCredentialAndCreatePairingCode(
  pool: Pool,
  organizationId: string,
  workerId: string,
  apiKeyId: string,
  token: string,
) {
  const pairing = preparePairingToken(token);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const worker = await client.query(
      `UPDATE workers SET api_key_id = $3, updated_at = now()
       WHERE organization_id = $1 AND id = $2 AND status IN ('active', 'paused')
       RETURNING id`,
      [organizationId, workerId, apiKeyId],
    );
    if (!worker.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }
    await storePairingCode(client, organizationId, workerId, pairing);
    await client.query("COMMIT");
    return pairing.code;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function consumeWorkerPairingCode(
  pool: Pool,
  code: string,
): Promise<{ organizationId: string; workerId: string; token: string } | null> {
  if (!CODE_PATTERN.test(code)) return null;
  const codeHash = createHash("sha256").update(code, "utf8").digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      organizationId: string;
      workerId: string;
      ciphertext: Buffer;
      nonce: Buffer;
      authTag: Buffer;
    }>(
      `DELETE FROM worker_pairing_codes AS pairing
       USING workers AS worker
       WHERE pairing.code_hash = $1 AND pairing.worker_id = worker.id
         AND pairing.expires_at > now() AND worker.status IN ('active', 'paused')
       RETURNING pairing.organization_id AS "organizationId", pairing.worker_id AS "workerId",
         pairing.token_ciphertext AS ciphertext, pairing.token_nonce AS nonce,
         pairing.token_auth_tag AS "authTag"`,
      [codeHash],
    );
    const row = result.rows[0];
    if (!row) {
      await client.query("COMMIT");
      return null;
    }
    const token = decryptToken(row);
    await client.query("COMMIT");
    return { organizationId: row.organizationId, workerId: row.workerId, token };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
