import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { createArtifact, MAX_ARTIFACT_BYTES } from "@/lib/artifacts";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { hasValidLease, workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 16 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (!isJsonObject(body)) return apiError("Provide a JSON object.");
  const direction = body.direction;
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  if (direction !== "input" && direction !== "output")
    return apiError("direction must be input or output.");
  const actor = await authorizeRequest(
    request,
    organizationId,
    direction === "input" ? ACTIONS.jobsSubmit : ACTIONS.jobsReport,
    { workerOnly: direction === "output" },
  );
  if (isResponse(actor)) return actor;
  const rawFileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  const fileName = Array.from(
    rawFileName.replaceAll("/", "_").replaceAll("\\", "_"),
    (character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? "_" : character;
    },
  ).join("");
  const contentType =
    typeof body.contentType === "string"
      ? body.contentType.trim().slice(0, 255)
      : "application/octet-stream";
  const sizeBytes = Number(body.sizeBytes);
  if (
    !fileName ||
    fileName.length > 255 ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 1 ||
    sizeBytes > MAX_ARTIFACT_BYTES
  ) {
    return apiError("Provide a file name and a file size from 1 byte to 1 GB.");
  }
  const pool = await getPool();
  let workerId: string | undefined;
  if (direction === "output") {
    const jobId = body.jobId;
    const leaseToken = body.leaseToken;
    if (typeof jobId !== "string" || typeof leaseToken !== "string")
      return apiError("Output uploads require jobId and leaseToken.");
    const worker = await workerForActor(pool, actor);
    if (!worker) return apiError("This worker is not registered or is disabled.", 403);
    if (!(await hasValidLease(pool, { organizationId, jobId, workerId: worker.id, leaseToken })))
      return apiError("The job lease is invalid or expired.", 409);
    workerId = worker.id;
  }
  try {
    const artifact = await createArtifact(pool, actor, {
      organizationId,
      direction,
      fileName,
      contentType,
      sizeBytes,
      ...(direction === "output" && typeof body.jobId === "string" ? { jobId: body.jobId } : {}),
      ...(workerId ? { workerId } : {}),
    });
    return Response.json(
      { artifact, partBytes: 8 * 1024 * 1024 },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Could not initialize artifact upload.",
      503,
    );
  }
}
