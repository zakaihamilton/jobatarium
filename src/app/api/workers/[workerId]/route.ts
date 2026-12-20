import { getPool } from "@/db";
import { ACTIONS, WORKER_KEY_ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { disableWorker, setWorkerStatus } from "@/lib/jobs";
import { authorizeRequest, consumerRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";
import { rotateWorkerCredentialAndCreatePairingCode } from "@/lib/worker-pairing";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ workerId: string }> }) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (!isJsonObject(body)) return apiError("Provide a JSON object.");
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.workersManage);
  if (isResponse(actor)) return actor;
  if (actor.source !== "session")
    return apiError("Sign in with an organization admin account to manage workers.", 403);
  const { workerId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(workerId)) return apiError("Worker not found.", 404);
  const pool = await getPool();
  if (body.action === "pause" || body.action === "resume") {
    const worker = await setWorkerStatus(pool, organizationId, workerId, body.action);
    if (!worker) {
      const existing = await pool.query(
        `SELECT status FROM workers WHERE id = $1 AND organization_id = $2`,
        [workerId, organizationId],
      );
      if (!existing.rows[0]) return apiError("Worker not found.", 404);
      return apiError("Worker status changed. Refresh the page and try again.", 409);
    }
    return Response.json({ worker }, { headers: NO_STORE_HEADERS });
  }
  if (body.action !== "rotate") return apiError("Set action to rotate, pause, or resume.");
  const existing = await pool.query(
    `SELECT id, service_principal_id AS "servicePrincipalId", api_key_id AS "apiKeyId"
     FROM workers WHERE id = $1 AND organization_id = $2 AND status IN ('active', 'paused')`,
    [workerId, organizationId],
  );
  const worker = existing.rows[0];
  if (!worker) return apiError("Worker not found.", 404);
  try {
    const keyValue = await consumerRequest(
      actor.token,
      `/api/auth/consumer/integrations/${encodeURIComponent(worker.servicePrincipalId)}/keys`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId,
          scopeKind: "product",
          actions: WORKER_KEY_ACTIONS,
          ...(typeof worker.apiKeyId === "string" ? { rotateFromApiKeyId: worker.apiKeyId } : {}),
        }),
      },
    );
    if (
      !isJsonObject(keyValue) ||
      !isJsonObject(keyValue.key) ||
      typeof keyValue.key.apiKeyId !== "string" ||
      typeof keyValue.token !== "string"
    ) {
      throw new Error("Perminister did not return a replacement worker API key.");
    }
    const pairingCode = await rotateWorkerCredentialAndCreatePairingCode(
      pool,
      organizationId,
      workerId,
      keyValue.key.apiKeyId,
      keyValue.token,
    );
    if (!pairingCode) return apiError("Worker is disabled and cannot rotate its key.", 409);
    return Response.json({ workerId, pairingCode }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not rotate worker key.", 502);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ workerId: string }> }) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.workersManage);
  if (isResponse(actor)) return actor;
  if (actor.source !== "session")
    return apiError("Sign in with an organization admin account to manage workers.", 403);
  const { workerId } = await context.params;
  const pool = await getPool();
  const worker = await disableWorker(pool, organizationId, workerId);
  if (!worker) return apiError("Worker not found.", 404);
  try {
    await consumerRequest(
      actor.token,
      `/api/auth/consumer/integrations/${encodeURIComponent(worker.servicePrincipalId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "disabled" }),
      },
    );
  } catch (error) {
    await pool.query(
      `UPDATE workers SET status = $2, updated_at = now()
       WHERE id = $1 AND status = 'disabled'`,
      [workerId, worker.previousStatus],
    );
    return apiError(
      error instanceof Error ? error.message : "Could not disable worker integration.",
      502,
    );
  }
  return Response.json({ disabled: true }, { headers: NO_STORE_HEADERS });
}
