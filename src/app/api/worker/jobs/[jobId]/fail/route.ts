import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { finishJob } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { dispatchSystemConceptsCallbacks } from "@/lib/systemconcepts-callback";
import { readWorkerJobRequest } from "@/lib/worker-request";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const input = await readWorkerJobRequest(request, context, {
    bodyLimit: 32 * 1024,
    requireErrorMessage: true,
    requireProgress: true,
  });
  if (isResponse(input)) return input;
  const { body, jobId, organizationId, pool, worker } = input;
  const job = await finishJob(pool, {
    organizationId,
    jobId,
    workerId: worker.id,
    leaseToken: body.leaseToken,
    state: "failed",
    errorMessage: String(body.errorMessage).slice(0, 4000),
    progress: (body.progress ?? {}) as Record<string, unknown>,
  });
  if (!job) return apiError("The job lease is invalid or expired.", 409);
  await dispatchSystemConceptsCallbacks(pool, jobId).catch(() => undefined);
  return Response.json({ job }, { headers: NO_STORE_HEADERS });
}
