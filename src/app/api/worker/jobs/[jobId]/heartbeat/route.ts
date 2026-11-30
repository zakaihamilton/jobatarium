import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { reportProgress, workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  let body: unknown;
  try {
    body = await readJson(request, 32 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (
    !isJsonObject(body) ||
    typeof body.leaseToken !== "string" ||
    !isJsonObject(body.progress ?? {})
  )
    return apiError("Provide a leaseToken and progress object.");
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsReport, {
    workerOnly: true,
  });
  if (isResponse(actor)) return actor;
  const pool = await getPool();
  const worker = await workerForActor(pool, actor);
  const { jobId } = await context.params;
  if (!worker) return apiError("This worker is not registered or is disabled.", 403);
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
