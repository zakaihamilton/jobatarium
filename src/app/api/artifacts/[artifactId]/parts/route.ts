import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { canManageArtifact, getArtifact, signedArtifactPartUrls } from "@/lib/artifacts";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ artifactId: string }> }) {
  const organizationId = await resolveOrganizationId(request);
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
  if (!canManageArtifact(actor, artifact)) return apiError("You cannot upload this artifact.", 403);
  if (artifact.direction === "output") {
    const worker = await workerForActor(pool, actor);
    if (!worker || worker.id !== artifact.uploadedByWorkerId)
      return apiError("This artifact belongs to another worker.", 403);
  }
  try {
    return Response.json(
      { parts: await signedArtifactPartUrls(artifact), partBytes: 8 * 1024 * 1024 },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not sign upload parts.", 409);
  }
}
