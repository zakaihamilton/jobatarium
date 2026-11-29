import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { artifactDownloadUrl, getArtifact } from "@/lib/artifacts";
import { apiError, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { claimJob, workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsClaim, {
    workerOnly: true,
  });
  if (isResponse(actor)) return actor;
  const pool = await getPool();
  const worker = await workerForActor(pool, actor);
  if (!worker) return apiError("This worker is not registered or is disabled.", 403);
  const requestedLeaseSeconds =
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).leaseSeconds === "number"
      ? Number((body as Record<string, unknown>).leaseSeconds)
      : undefined;
  const claim = await claimJob(pool, actor, worker.id, requestedLeaseSeconds);
  if (!claim)
    return Response.json({ job: null, pollAfterSeconds: 5 }, { headers: NO_STORE_HEADERS });
  const inputArtifacts = await Promise.all(
    claim.inputArtifacts.map(async (item) => {
      const artifact = await getArtifact(pool, organizationId, item.id);
      if (!artifact) return null;
      return { ...item, downloadUrl: await artifactDownloadUrl(artifact) };
    }),
  );
  return Response.json(
    { ...claim, inputArtifacts: inputArtifacts.filter(Boolean) },
    { headers: NO_STORE_HEADERS },
  );
}
