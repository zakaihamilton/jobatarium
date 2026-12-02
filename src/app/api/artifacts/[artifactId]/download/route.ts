import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { artifactDownloadUrl, getArtifact } from "@/lib/artifacts";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ artifactId: string }> }) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsRead);
  if (isResponse(actor)) return actor;
  const { artifactId } = await context.params;
  const artifact = await getArtifact(await getPool(), organizationId, artifactId);
  if (!artifact?.jobId) return apiError("Artifact not found.", 404);
  try {
    return Response.json(
      { url: await artifactDownloadUrl(artifact), expiresInSeconds: 900 },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not create download URL.", 409);
  }
}
