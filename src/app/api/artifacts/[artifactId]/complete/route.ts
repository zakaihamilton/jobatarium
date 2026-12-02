import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { canManageArtifact, completeArtifact, getArtifact } from "@/lib/artifacts";
import { hasValidLease, workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ artifactId: string }> }) {
  let body: unknown = {};
  try {
    if (request.body) body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const { artifactId } = await context.params;
  const pool = await getPool();
  const artifact = await getArtifact(pool, organizationId, artifactId);
  if (!artifact) return apiError("Artifact not found.", 404);
  const actor = await authorizeRequest(
    request,
    organizationId,
    artifact.direction === "input" ? ACTIONS.jobsSubmit : ACTIONS.jobsReport,
    { workerOnly: artifact.direction === "output" },
  );
  if (isResponse(actor)) return actor;
  if (!canManageArtifact(actor, artifact)) return apiError("You cannot complete this upload.", 403);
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
