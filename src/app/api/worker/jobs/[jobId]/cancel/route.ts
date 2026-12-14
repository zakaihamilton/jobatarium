import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { finishJob } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { readWorkerJobRequest } from "@/lib/worker-request";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const input = await readWorkerJobRequest(request, context, {
    bodyLimit: 32 * 1024,
    requireProgress: true,
  });
  if (isResponse(input)) return input;
  const { body, jobId, organizationId, pool, worker } = input;
  const job = await finishJob(pool, {
    organizationId,
    jobId,
    workerId: worker.id,
    leaseToken: body.leaseToken,
    state: "cancelled",
    progress: (body.progress ?? {}) as Record<string, unknown>,
  });
  if (!job) return apiError("The job lease is invalid or expired.", 409);
  return Response.json({ job }, { headers: NO_STORE_HEADERS });
}
