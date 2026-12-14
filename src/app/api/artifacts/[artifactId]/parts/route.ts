import { apiError, NO_STORE_HEADERS } from "@/lib/api-response";
import { signedArtifactPartUrls } from "@/lib/artifacts";
import { workerForActor } from "@/lib/jobs";
import { isResponse } from "@/lib/route-auth";
import { getAuthorizedArtifact } from "@/lib/artifact-route";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ artifactId: string }> }) {
  const { artifactId } = await context.params;
  const artifactContext = await getAuthorizedArtifact(
    request,
    artifactId,
    undefined,
    "You cannot upload this artifact.",
  );
  if (isResponse(artifactContext)) return artifactContext;
  const { artifact, actor } = artifactContext;
  const { pool } = artifactContext;
  if (artifact.direction === "output") {
    const worker = await workerForActor(pool, actor);
    if (!worker || worker.id !== artifact.uploadedByWorkerId)
      return apiError("This artifact belongs to another worker.", 403);
  }
  try {
    return Response.json(
      { parts: await signedArtifactPartUrls(artifact), partBytes: 8 * 1024 * 1024 },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not sign upload parts.", 409);
  }
}
