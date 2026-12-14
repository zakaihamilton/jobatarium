import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { artifactDownloadUrl, getArtifact } from "@/lib/artifacts";
import { claimJob } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { authenticateWorkerRequest } from "@/lib/worker-request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const authenticated = await authenticateWorkerRequest(request, body, ACTIONS.jobsClaim);
  if (isResponse(authenticated)) return authenticated;
  const { actor, organizationId, pool, worker } = authenticated;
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
