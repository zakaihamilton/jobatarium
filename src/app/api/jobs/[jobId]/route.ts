import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { deleteJob, getJobDetail } from "@/lib/jobs";
import { getJobActionContext, canActOnJobOwnerOrAdmin } from "@/lib/job-action-route";
import { authorizeOrganizationRequest, isResponse } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const authorization = await authorizeOrganizationRequest(request, ACTIONS.jobsRead);
  if (isResponse(authorization)) return authorization;
  const { actor } = authorization;
  const { jobId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return apiError("Job not found.", 404);
  const job = await getJobDetail(await getPool(), actor.organizationId, jobId);
  if (!job) return apiError("Job not found.", 404);
  return Response.json({ job }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return apiError("Job not found.", 404);
  const route = await getJobActionContext(request, context);
  if (isResponse(route)) return route;
  const { organizationId, pool, ownership, isAdmin } = route;
  const allowed = await canActOnJobOwnerOrAdmin(request, organizationId, {
    ownershipAllowed: ownership.allowed,
    isAdmin,
    adminsMayAct: true,
    action: "delete",
  });
  if (isResponse(allowed)) return allowed;
  if (!["succeeded", "failed", "cancelled"].includes(ownership.job.state)) {
    return apiError("Stop the job and wait for it to finish before deleting it.", 409);
  }
  const deleted = await deleteJob(pool, organizationId, jobId);
  if (!deleted) return apiError("The job changed before it could be deleted.", 409);
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}
