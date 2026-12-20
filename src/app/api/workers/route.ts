import { getPool } from "@/db";
import { ACTIONS, WORKER_KEY_ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJsonObject } from "@/lib/api-response";
import { createWorker, listWorkers } from "@/lib/jobs";
import { authorizeRequest, consumerRequest } from "@/lib/perminister";
import { authorizeOrganizationRequest, isResponse, resolveOrganizationId } from "@/lib/route-auth";
import { createWorkerPairingCode } from "@/lib/worker-pairing";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authorization = await authorizeOrganizationRequest(request, ACTIONS.jobsRead);
  if (isResponse(authorization)) return authorization;
  const { organizationId } = authorization;
  return Response.json(
    { workers: await listWorkers(await getPool(), organizationId) },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(request: Request) {
  const body = await readJsonObject(request, { maxBytes: 16 * 1024 });
  if (isResponse(body)) return body;
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.workersManage);
  if (isResponse(actor)) return actor;
  if (actor.source !== "session")
    return apiError("Sign in with an organization admin account to register workers.", 403);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const capabilities = body.capabilities;
  if (name.length < 2 || name.length > 80)
    return apiError("Worker name must be 2 to 80 characters.");
  if (
    !Array.isArray(capabilities) ||
    capabilities.length < 1 ||
    capabilities.length > 50 ||
    !capabilities.every(
      (item) =>
        typeof item === "string" && (/^[a-z][a-z0-9_.-]{1,127}$/.test(item) || item === "*"),
    )
  ) {
    return apiError("Provide one or more valid handler capabilities.");
  }
  const pool = await getPool();
  try {
    const integrationValue = await consumerRequest(actor.token, "/api/auth/consumer/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, name }),
    });
    if (
      !isJsonObject(integrationValue) ||
      !isJsonObject(integrationValue.integration) ||
      typeof integrationValue.integration.servicePrincipalId !== "string"
    ) {
      return apiError("Perminister returned an invalid integration record.", 502);
    }
    const servicePrincipalId = integrationValue.integration.servicePrincipalId;
    const keyValue = await consumerRequest(
      actor.token,
      `/api/auth/consumer/integrations/${encodeURIComponent(servicePrincipalId)}/keys`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, scopeKind: "product", actions: WORKER_KEY_ACTIONS }),
      },
    );
    if (
      !isJsonObject(keyValue) ||
      !isJsonObject(keyValue.key) ||
      typeof keyValue.key.apiKeyId !== "string" ||
      typeof keyValue.token !== "string"
    ) {
      throw new Error("Perminister did not return a worker API key.");
    }
    const worker = await createWorker(pool, {
      organizationId,
      servicePrincipalId,
      apiKeyId: keyValue.key.apiKeyId,
      name,
      capabilities: capabilities as string[],
    });
    const pairingCode = await createWorkerPairingCode(
      pool,
      organizationId,
      worker.id,
      keyValue.token,
    );
    return Response.json({ worker, pairingCode }, { status: 201, headers: NO_STORE_HEADERS });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not register worker.", 502);
  }
}
