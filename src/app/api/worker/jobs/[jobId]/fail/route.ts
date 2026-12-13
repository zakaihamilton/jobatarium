import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { finishJob, workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";
import { dispatchSystemConceptsCallbacks } from "@/lib/systemconcepts-callback";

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
    typeof body.errorMessage !== "string" ||
    !isJsonObject(body.progress ?? {})
  )
    return apiError("Provide a leaseToken and errorMessage.");
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsReport, {
    workerOnly: true,
  });
  if (isResponse(actor)) return actor;
  const pool = await getPool();
  const worker = await workerForActor(pool, actor);
  if (!worker) return apiError("This worker is not registered or is disabled.", 403);
  const { jobId } = await context.params;
  const job = await finishJob(pool, {
    organizationId,
    jobId,
    workerId: worker.id,
    leaseToken: body.leaseToken,
    state: "failed",
    errorMessage: body.errorMessage.slice(0, 4000),
    progress: (body.progress ?? {}) as Record<string, unknown>,
  });
  if (!job) return apiError("The job lease is invalid or expired.", 409);
  await dispatchSystemConceptsCallbacks(pool, jobId).catch(() => undefined);
  return Response.json({ job }, { headers: NO_STORE_HEADERS });
}
