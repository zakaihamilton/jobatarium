import "server-only";

import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { mayRetryJob } from "@/lib/jobs";
import { requestJobStop, restartJob, retryJob } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export async function getJobActionContext(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  let actor = await authorizeRequest(request, organizationId, ACTIONS.jobsSubmit);
  let isAdmin = false;
  if (isResponse(actor)) {
    const managed = await authorizeRequest(request, organizationId, ACTIONS.jobsManage);
    if (isResponse(managed)) return actor;
    actor = managed;
    isAdmin = true;
  }
  const { jobId } = await context.params;
  const pool = await getPool();
  const ownership = await mayRetryJob(pool, actor, jobId, isAdmin);
  if (!ownership.job) return apiError("Job not found.", 404);
  return { organizationId, jobId, pool, ownership, isAdmin };
}

export async function canActOnJobOwnerOrAdmin(
  request: Request,
  organizationId: string,
  options: {
    ownershipAllowed: boolean;
    isAdmin: boolean;
    adminsMayAct: boolean;
    action: "restart" | "retry" | "stop" | "delete";
  },
) {
  if (options.ownershipAllowed) return true;
  if (options.isAdmin) return options.adminsMayAct;
  const admin = await authorizeRequest(request, organizationId, ACTIONS.jobsManage);
  return isResponse(admin)
    ? apiError(`You can ${options.action} only jobs you submitted.`, 403)
    : true;
}

type JobAction = "restart" | "retry" | "stop";

const jobActionConfiguration: Record<
  JobAction,
  { adminsMayAct: boolean; allowedStates: string[]; conflictMessage: string }
> = {
  restart: {
    adminsMayAct: true,
    allowedStates: ["succeeded", "cancelled"],
    conflictMessage: "Only succeeded or cancelled jobs can be restarted.",
  },
  retry: {
    adminsMayAct: false,
    allowedStates: ["failed"],
    conflictMessage: "Only a failed job can be retried.",
  },
  stop: {
    adminsMayAct: true,
    allowedStates: ["queued", "running"],
    conflictMessage: "Only queued or running jobs can be stopped.",
  },
};

const jobActionMutation = {
  restart: restartJob,
  retry: retryJob,
  stop: requestJobStop,
};

const jobActionFailure = {
  restart: "The job changed before it could be restarted.",
  retry: "This job has used all of its attempts.",
  stop: "The job changed before it could be stopped.",
};

export async function handleJobAction(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
  action: JobAction,
) {
  const route = await getJobActionContext(request, context);
  if (isResponse(route)) return route;
  const { organizationId, jobId, pool, ownership, isAdmin } = route;
  const configuration = jobActionConfiguration[action];
  const allowed = await canActOnJobOwnerOrAdmin(request, organizationId, {
    ownershipAllowed: ownership.allowed,
    isAdmin,
    adminsMayAct: configuration.adminsMayAct,
    action,
  });
  if (isResponse(allowed)) return allowed;
  if (!allowed || !configuration.allowedStates.includes(ownership.job.state))
    return apiError(configuration.conflictMessage, 409);
  const job = await jobActionMutation[action](pool, organizationId, jobId);
  if (!job) return apiError(jobActionFailure[action], 409);
  return Response.json({ job }, { status: 202, headers: NO_STORE_HEADERS });
}
