import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { getJobDetail } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsRead);
  if (isResponse(actor)) return actor;
  const { jobId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return apiError("Job not found.", 404);
  const job = await getJobDetail(await getPool(), actor.organizationId, jobId);
  if (!job) return apiError("Job not found.", 404);
  return Response.json({ job }, { headers: NO_STORE_HEADERS });
}
