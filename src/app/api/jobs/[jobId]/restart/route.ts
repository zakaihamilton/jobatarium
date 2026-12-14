import { handleJobAction } from "@/lib/job-action-route";

export const runtime = "nodejs";

export const POST = (request: Request, context: { params: Promise<{ jobId: string }> }) =>
  handleJobAction(request, context, "restart");
