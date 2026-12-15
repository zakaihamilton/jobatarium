import "server-only";

import {
  AbortMultipartUploadCommand,
  type CompletedPart,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const MULTIPART_PART_BYTES = 8 * 1024 * 1024;
export const MAX_ARTIFACT_BYTES = 1024 * 1024 * 1024;
const URL_TTL_SECONDS = 15 * 60;

let cachedClient: { client: S3Client; bucket: string } | null = null;

function config() {
  const endpoint = process.env.ARTIFACTS_SPACES_ENDPOINT?.trim();
  const region = process.env.ARTIFACTS_SPACES_REGION?.trim();
  const bucket = process.env.ARTIFACTS_SPACES_BUCKET?.trim();
  const accessKeyId = process.env.ARTIFACTS_SPACES_ACCESS_KEY?.trim();
  const secretAccessKey = process.env.ARTIFACTS_SPACES_SECRET_KEY?.trim();
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Private artifact storage is not configured.");
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("The artifact Spaces endpoint is invalid.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("The artifact Spaces endpoint must be a clean HTTPS URL.");
  }
  if (!cachedClient || cachedClient.bucket !== bucket) {
    cachedClient = {
      bucket,
      client: new S3Client({
        endpoint: url.origin,
        region,
        forcePathStyle: false,
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: { accessKeyId, secretAccessKey },
      }),
    };
  }
  return { ...cachedClient, region };
}

export function artifactPartCount(sizeBytes: number) {
  return Math.ceil(sizeBytes / MULTIPART_PART_BYTES);
}

export async function createMultipartObject(input: {
  key: string;
  fileName: string;
  contentType: string;
}) {
  const { client, bucket } = config();
  const result = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: input.key,
      ContentType: input.contentType,
      Metadata: { "original-file-name": input.fileName },
    }),
  );
  if (!result.UploadId) throw new Error("Spaces did not create a multipart upload.");
  return result.UploadId;
}

export async function createPartUploadUrl(key: string, uploadId: string, partNumber: number) {
  const { client, bucket } = config();
  return getSignedUrl(
    client,
    new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }),
    {
      expiresIn: URL_TTL_SECONDS,
    },
  );
}

export async function completeMultipartObject(key: string, uploadId: string) {
  const { client, bucket } = config();
  const parts: CompletedPart[] = [];
  let partNumberMarker: string | undefined;
  do {
    const response = await client.send(
      new ListPartsCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        PartNumberMarker: partNumberMarker,
      }),
    );
    for (const part of response.Parts ?? []) {
      if (part.PartNumber && part.ETag)
        parts.push({ PartNumber: part.PartNumber, ETag: part.ETag });
    }
    partNumberMarker = response.IsTruncated ? response.NextPartNumberMarker : undefined;
  } while (partNumberMarker);
  if (!parts.length) throw new Error("No artifact upload parts were found.");
  parts.sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0));
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: { Parts: parts },
    }),
  );
  return parts.length;
}

export async function signedArtifactDownload(
  key: string,
  fileName: string,
  expiresInSeconds = 15 * 60,
) {
  const { client, bucket } = config();
  const safeName = fileName.replace(/[\r\n"\\]/g, "_").slice(0, 240);
  const get = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
  });
  return getSignedUrl(client, get, { expiresIn: Math.max(60, Math.min(3600, expiresInSeconds)) });
}

export async function artifactObjectSize(key: string) {
  const { client, bucket } = config();
  const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return result.ContentLength ?? 0;
}

export async function abortMultipartObject(key: string, uploadId: string) {
  const { client, bucket } = config();
  await client.send(
    new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }),
  );
}

export async function deleteArtifactObject(key: string) {
  const { client, bucket } = config();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
