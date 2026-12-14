import "server-only";

import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, readJson } from "@/lib/api-response";
import { workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

type WorkerAction =
  | typeof ACTIONS.jobsClaim
  | typeof ACTIONS.jobsReport
  | typeof ACTIONS.workersHeartbeat;

type WorkerJobPayload = Record<string, unknown> & { leaseToken: string };

export async function authenticateWorkerRequest(
  request: Request,
  body: unknown,
  action: WorkerAction,
) {
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, action, { workerOnly: true });
  if (isResponse(actor)) return actor;
  const pool = await getPool();
  const worker = await workerForActor(pool, actor);
  if (!worker) return apiError("This worker is not registered or is disabled.", 403);
  return { organizationId, actor, pool, worker };
}

export async function readWorkerJobRequest(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
  options: {
    bodyLimit: number;
    requireResult?: boolean;
    requireErrorMessage?: boolean;
    requireProgress?: boolean;
  },
) {
  let body: unknown;
  try {
    body = await readJson(request, options.bodyLimit);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (!isJsonObject(body)) return apiError("Provide a JSON object.");
  if (typeof body.leaseToken !== "string") return apiError("Provide a leaseToken.");
  if (options.requireResult && !isJsonObject(body.result ?? {}))
    return apiError("Provide a leaseToken and result object.");
  if (options.requireErrorMessage && typeof body.errorMessage !== "string")
    return apiError("Provide a leaseToken and errorMessage.");
  if (options.requireProgress && !isJsonObject(body.progress ?? {}))
    return apiError("Provide a leaseToken and progress object.");

  const authenticated = await authenticateWorkerRequest(request, body, ACTIONS.jobsReport);
  if (isResponse(authenticated)) return authenticated;
  const { jobId } = await context.params;
  return { ...authenticated, body: body as WorkerJobPayload, jobId };
}
