import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { workerForActor } from "@/lib/jobs";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.workersHeartbeat, {
    workerOnly: true,
  });
  if (isResponse(actor)) return actor;
  const pool = await getPool();
  const worker = await workerForActor(pool, actor);
  if (!worker) return apiError("This worker is not registered or is disabled.", 403);
  await pool.query(`UPDATE workers SET last_seen_at = now(), updated_at = now() WHERE id = $1`, [
    worker.id,
  ]);
  return Response.json(
    { workerId: worker.id, lastSeenAt: new Date().toISOString() },
    { headers: NO_STORE_HEADERS },
  );
}
