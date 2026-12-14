import { apiError, isJsonObject, NO_STORE_HEADERS } from "@/lib/api-response";
import { finishJob } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { dispatchSystemConceptsCallbacks } from "@/lib/systemconcepts-callback";
import { readWorkerJobRequest } from "@/lib/worker-request";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const input = await readWorkerJobRequest(request, context, {
    bodyLimit: 1024 * 1024,
    requireResult: true,
  });
  if (isResponse(input)) return input;
  const { body, jobId, organizationId, pool, worker } = input;
  const outputArtifactIds = body.outputArtifactIds ?? [];
  if (!Array.isArray(outputArtifactIds) || !outputArtifactIds.every((id) => typeof id === "string"))
    return apiError("outputArtifactIds must be a list of artifact IDs.");
  try {
    const job = await finishJob(pool, {
      organizationId,
      jobId,
      workerId: worker.id,
      leaseToken: body.leaseToken,
      state: "succeeded",
      result: body.result as Record<string, unknown>,
      ...(isJsonObject(body.progress) ? { progress: body.progress } : {}),
      outputArtifactIds: outputArtifactIds as string[],
    });
    if (!job) return apiError("The job lease is invalid or expired.", 409);
    await dispatchSystemConceptsCallbacks(pool, jobId).catch(() => undefined);
    return Response.json({ job }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not complete job.", 409);
  }
}
