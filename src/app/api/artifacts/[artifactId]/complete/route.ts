import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { completeArtifact } from "@/lib/artifacts";
import { hasValidLease, workerForActor } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { getAuthorizedArtifact } from "@/lib/artifact-route";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ artifactId: string }> }) {
  let body: unknown = {};
  try {
    if (request.body) body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const { artifactId } = await context.params;
  const artifactContext = await getAuthorizedArtifact(
    request,
    artifactId,
    body,
    "You cannot complete this upload.",
  );
  if (isResponse(artifactContext)) return artifactContext;
  const { organizationId, pool, artifact, actor } = artifactContext;
  if (artifact.direction === "output") {
    if (
      !isJsonObject(body) ||
      typeof body.jobId !== "string" ||
      typeof body.leaseToken !== "string"
    )
      return apiError("Output upload completion requires jobId and leaseToken.");
    if (artifact.jobId !== body.jobId)
      return apiError("This artifact was initialized for a different job.", 403);
    const worker = await workerForActor(pool, actor);
    if (
      !worker ||
      worker.id !== artifact.uploadedByWorkerId ||
      !(await hasValidLease(pool, {
        organizationId,
        jobId: body.jobId,
        workerId: worker.id,
        leaseToken: body.leaseToken,
      }))
    )
      return apiError("The worker lease is invalid or expired.", 409);
  }
  try {
    const completed = await completeArtifact(pool, artifact);
    return Response.json({ artifact: completed }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Could not complete artifact upload.",
      409,
    );
  }
}
