import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { createJob, listJobs } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";
import { isJsonObject } from "@/lib/api-response";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsRead);
  if (isResponse(actor)) return actor;
  const url = new URL(request.url);
  const rawState = url.searchParams.get("state");
  const state = ["queued", "running", "succeeded", "failed"].includes(rawState ?? "")
    ? (rawState as "queued" | "running" | "succeeded" | "failed")
    : undefined;
  const limit = Number(url.searchParams.get("limit") ?? 30);
  const result = await listJobs(await getPool(), actor.organizationId, {
    state,
    limit: Number.isFinite(limit) ? limit : 30,
    cursor: url.searchParams.get("cursor") ?? undefined,
  });
  return Response.json(result, { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (!isJsonObject(body)) return apiError("Provide a JSON object.");
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsSubmit);
  if (isResponse(actor)) return actor;
  const handler = body.handler;
  const payload = body.payload ?? {};
  const targetWorkerId = body.targetWorkerId;
  const artifactIds = body.artifactIds ?? [];
  if (typeof handler !== "string" || !/^[a-z][a-z0-9_.-]{1,127}$/.test(handler)) {
    return apiError("Provide a valid handler name.");
  }
  if (!isJsonObject(payload) || JSON.stringify(payload).length > 700_000)
    return apiError("Payload must be a JSON object under 700 KB.");
  if (
    !(
      targetWorkerId === undefined ||
      targetWorkerId === null ||
      (typeof targetWorkerId === "string" && /^[0-9a-f-]{36}$/i.test(targetWorkerId))
    )
  ) {
    return apiError("targetWorkerId must be a UUID.");
  }
  if (
    !Array.isArray(artifactIds) ||
    artifactIds.length > 50 ||
    !artifactIds.every((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))
  ) {
    return apiError("artifactIds must be an array of at most 50 UUIDs.");
  }
  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (
    idempotencyKey &&
    (idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey))
  ) {
    return apiError(
      "Idempotency-Key may contain up to 128 letters, digits, dots, underscores, colons, or dashes.",
    );
  }
  try {
    const job = await createJob(await getPool(), actor, {
      handler,
      payload,
      targetWorkerId: targetWorkerId ?? null,
      artifactIds,
      idempotencyKey,
    });
    return Response.json({ job }, { status: 202, headers: NO_STORE_HEADERS });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not queue job.", 409);
  }
}
