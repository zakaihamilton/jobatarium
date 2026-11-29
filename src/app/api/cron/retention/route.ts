import { getPool } from "@/db";
import { abortMultipartObject, deleteArtifactObject } from "@/lib/spaces";

export const runtime = "nodejs";
export const maxDuration = 60;

async function runRetention(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const pool = await getPool();
  const client = await pool.connect();
  let deletedJobs = 0;
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO artifact_deletion_queue (object_key, multipart_upload_id)
       SELECT a.object_key, a.multipart_upload_id FROM artifacts a
       LEFT JOIN organization_settings s ON s.organization_id = a.organization_id
       WHERE a.upload_expires_at < now() AND a.state = 'uploading'
       ON CONFLICT (object_key) DO NOTHING`,
    );
    await client.query(
      `DELETE FROM artifacts WHERE upload_expires_at < now() AND state = 'uploading'`,
    );
    const removed = await client.query(
      `WITH expired_jobs AS MATERIALIZED (
         SELECT j.id FROM jobs j LEFT JOIN organization_settings s ON s.organization_id = j.organization_id
         WHERE j.terminal_at IS NOT NULL AND j.terminal_at < now() - make_interval(days => COALESCE(s.retention_days, 90))
       ), queued_objects AS (
         INSERT INTO artifact_deletion_queue (object_key, multipart_upload_id)
         SELECT a.object_key, a.multipart_upload_id FROM artifacts a JOIN expired_jobs e ON e.id = a.job_id
         ON CONFLICT (object_key) DO NOTHING RETURNING object_key
       ), deleted_jobs AS (
         DELETE FROM jobs j USING expired_jobs e WHERE j.id = e.id RETURNING j.id
       ) SELECT count(*)::int AS count FROM deleted_jobs`,
    );
    deletedJobs = removed.rows[0]?.count ?? 0;
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.release();
    throw error;
  }
  client.release();

  const pending = await pool.query(
    `SELECT object_key AS "objectKey", multipart_upload_id AS "multipartUploadId"
     FROM artifact_deletion_queue ORDER BY queued_at LIMIT 100`,
  );
  let deletedObjects = 0;
  let failedObjects = 0;
  for (const item of pending.rows) {
    try {
      if (item.multipartUploadId)
        await abortMultipartObject(item.objectKey, item.multipartUploadId);
      await deleteArtifactObject(item.objectKey);
      await pool.query(`DELETE FROM artifact_deletion_queue WHERE object_key = $1`, [
        item.objectKey,
      ]);
      deletedObjects += 1;
    } catch (error) {
      await pool.query(
        `UPDATE artifact_deletion_queue SET attempts = attempts + 1, last_error = $2 WHERE object_key = $1`,
        [
          item.objectKey,
          error instanceof Error ? error.message.slice(0, 500) : "Spaces deletion failed",
        ],
      );
      failedObjects += 1;
    }
  }
  return Response.json(
    { deletedJobs, deletedObjects, failedObjects },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request) {
  return runRetention(request);
}
export async function POST(request: Request) {
  return runRetention(request);
}
