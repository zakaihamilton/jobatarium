import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { mayRetryJob, retryJob } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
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
  let allowed = ownership.allowed;
  if (!allowed && !isAdmin) {
    const admin = await authorizeRequest(request, organizationId, ACTIONS.jobsManage);
    if (isResponse(admin)) return apiError("You can retry only jobs you submitted.", 403);
    allowed = true;
  }
  if (!allowed || ownership.job.state !== "failed")
    return apiError("Only a failed job can be retried.", 409);
  const job = await retryJob(pool, organizationId, jobId);
  if (!job) return apiError("This job has used all of its attempts.", 409);
  return Response.json({ job }, { status: 202, headers: NO_STORE_HEADERS });
}
