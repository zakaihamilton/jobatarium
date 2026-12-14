import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { isResponse } from "@/lib/route-auth";
import { authenticateWorkerRequest } from "@/lib/worker-request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  const authenticated = await authenticateWorkerRequest(request, body, ACTIONS.workersHeartbeat);
  if (isResponse(authenticated)) return authenticated;
  const { pool, worker } = authenticated;
  await pool.query(`UPDATE workers SET last_seen_at = now(), updated_at = now() WHERE id = $1`, [
    worker.id,
  ]);
  return Response.json(
    { workerId: worker.id, lastSeenAt: new Date().toISOString() },
    { headers: NO_STORE_HEADERS },
  );
}
