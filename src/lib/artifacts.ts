import "server-only";

import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { AuthorizedActor } from "./perminister";
import {
  abortMultipartObject,
  artifactObjectSize,
  artifactPartCount,
  completeMultipartObject,
  createMultipartObject,
  createPartUploadUrl,
  deleteArtifactObject,
  MAX_ARTIFACT_BYTES,
  signedArtifactDownload,
} from "./spaces";

export { MAX_ARTIFACT_BYTES };

export type ArtifactRow = {
  id: string;
  organizationId: string;
  jobId: string | null;
  direction: "input" | "output";
  state: "uploading" | "ready" | "failed";
  objectKey: string;
  multipartUploadId: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBySubjectId: string | null;
  uploadedByWorkerId: string | null;
  uploadExpiresAt: string | null;
};

export async function createArtifact(
  pool: Pool,
  actor: AuthorizedActor,
  input: {
    organizationId: string;
    direction: "input" | "output";
    jobId?: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    workerId?: string;
  },
) {
  const id = randomUUID();
  const objectKey = `${input.organizationId}/${input.direction}/${id}`;
  const uploadedBySubjectId =
    actor.subjectId ?? (actor.servicePrincipalId ? `sp:${actor.servicePrincipalId}` : null);
  const uploadId = await createMultipartObject({
    key: objectKey,
    fileName: input.fileName,
    contentType: input.contentType,
  });
  try {
    const result = await pool.query<ArtifactRow>(
      `INSERT INTO artifacts (id, organization_id, job_id, direction, state, object_key, multipart_upload_id,
       file_name, content_type, size_bytes, uploaded_by_subject_id, uploaded_by_worker_id,
       upload_expires_at)
       VALUES ($1, $2, $3, $4, 'uploading', $5, $6, $7, $8, $9, $10, $11, now() + interval '24 hours')
       RETURNING id, organization_id AS "organizationId", job_id AS "jobId", direction, state, object_key AS "objectKey",
       multipart_upload_id AS "multipartUploadId", file_name AS "fileName", content_type AS "contentType",
       size_bytes::int AS "sizeBytes", uploaded_by_subject_id AS "uploadedBySubjectId",
       uploaded_by_worker_id AS "uploadedByWorkerId", upload_expires_at AS "uploadExpiresAt"`,
      [
        id,
        input.organizationId,
        input.jobId ?? null,
        input.direction,
        objectKey,
        uploadId,
        input.fileName,
        input.contentType,
        input.sizeBytes,
        uploadedBySubjectId,
        input.workerId ?? null,
      ],
    );
    return result.rows[0];
  } catch (error) {
    await abortMultipartObject(objectKey, uploadId).catch(() => undefined);
    throw error;
  }
}

export async function getArtifact(pool: Pool, organizationId: string, artifactId: string) {
  const result = await pool.query<ArtifactRow>(
    `SELECT id, organization_id AS "organizationId", job_id AS "jobId", direction, state, object_key AS "objectKey",
     multipart_upload_id AS "multipartUploadId", file_name AS "fileName", content_type AS "contentType",
     size_bytes::int AS "sizeBytes", uploaded_by_subject_id AS "uploadedBySubjectId",
     uploaded_by_worker_id AS "uploadedByWorkerId", upload_expires_at AS "uploadExpiresAt"
     FROM artifacts WHERE organization_id = $1 AND id = $2`,
    [organizationId, artifactId],
  );
  return result.rows[0] ?? null;
}

export function canManageArtifact(actor: AuthorizedActor, artifact: ArtifactRow) {
  const owner =
    actor.subjectId ?? (actor.servicePrincipalId ? `sp:${actor.servicePrincipalId}` : null);
  return Boolean(owner && artifact.uploadedBySubjectId === owner);
}

export async function signedArtifactPartUrls(artifact: ArtifactRow) {
  if (artifact.state !== "uploading" || !artifact.multipartUploadId) {
    throw new Error("This artifact is not accepting upload parts.");
  }
  const count = artifactPartCount(artifact.sizeBytes);
  const parts = await Promise.all(
    Array.from({ length: count }, async (_, index) => ({
      partNumber: index + 1,
      url: await createPartUploadUrl(
        artifact.objectKey,
        artifact.multipartUploadId as string,
        index + 1,
      ),
    })),
  );
  return parts;
}

export async function completeArtifact(pool: Pool, artifact: ArtifactRow) {
  if (artifact.state === "ready") return artifact;
  if (artifact.state !== "uploading" || !artifact.multipartUploadId)
    throw new Error("Artifact upload is no longer available.");
  await completeMultipartObject(artifact.objectKey, artifact.multipartUploadId);
  const actualSize = await artifactObjectSize(artifact.objectKey);
  if (actualSize !== artifact.sizeBytes || actualSize > MAX_ARTIFACT_BYTES) {
    console.warn(
      `[artifacts] size mismatch for ${artifact.id}: stored ${actualSize} bytes, declared ${artifact.sizeBytes} bytes`,
    );
    await deleteArtifactObject(artifact.objectKey).catch(() => undefined);
    await pool.query(
      `UPDATE artifacts SET state = 'failed', multipart_upload_id = NULL WHERE id = $1`,
      [artifact.id],
    );
    throw new Error(
      `Uploaded file size ${actualSize} bytes does not match the declared size ${artifact.sizeBytes} bytes.`,
    );
  }
  const result = await pool.query<ArtifactRow>(
    `UPDATE artifacts SET state = 'ready', multipart_upload_id = NULL, upload_expires_at = NULL,
      completed_at = now() WHERE id = $1 AND state = 'uploading'
      RETURNING id, organization_id AS "organizationId", job_id AS "jobId", direction, state, object_key AS "objectKey",
      multipart_upload_id AS "multipartUploadId", file_name AS "fileName", content_type AS "contentType",
      size_bytes::int AS "sizeBytes", uploaded_by_subject_id AS "uploadedBySubjectId",
      uploaded_by_worker_id AS "uploadedByWorkerId", upload_expires_at AS "uploadExpiresAt"`,
    [artifact.id],
  );
  return result.rows[0] ?? (await getArtifact(pool, artifact.organizationId, artifact.id));
}

export async function artifactDownloadUrl(
  artifact: Pick<ArtifactRow, "state" | "objectKey" | "fileName">,
) {
  if (artifact.state !== "ready") throw new Error("Artifact is not ready to download.");
  return signedArtifactDownload(artifact.objectKey, artifact.fileName);
}
