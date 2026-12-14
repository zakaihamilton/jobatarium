import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { reportProgress } from "@/lib/jobs";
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
  const leaseSeconds = Number(body.leaseSeconds ?? 60);
  const report = await reportProgress(
    pool,
    organizationId,
    jobId,
    worker.id,
    body.leaseToken,
    body.progress as Record<string, unknown>,
    leaseSeconds,
  );
  if (!report) return apiError("The job lease is invalid or expired.", 409);
  return Response.json(
    {
      acknowledged: true,
      cancelRequested: report.cancelRequested,
      leaseExpiresInSeconds: Math.max(15, Math.min(300, leaseSeconds)),
    },
    { headers: NO_STORE_HEADERS },
  );
}
