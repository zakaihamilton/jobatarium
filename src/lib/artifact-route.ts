import "server-only";

import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError } from "@/lib/api-response";
import { canManageArtifact, getArtifact } from "@/lib/artifacts";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export async function getAuthorizedArtifact(
  request: Request,
  artifactId: string,
  body: unknown,
  permissionMessage: string,
) {
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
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
  if (!canManageArtifact(actor, artifact)) return apiError(permissionMessage, 403);
  return { organizationId, pool, artifact, actor };
}
