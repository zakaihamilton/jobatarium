import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, isJsonObject, NO_STORE_HEADERS, readJson } from "@/lib/api-response";
import { authorizeRequest } from "@/lib/perminister";
import { isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const organizationId = await resolveOrganizationId(request);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.jobsRead);
  if (isResponse(actor)) return actor;
  const result = await (await getPool()).query(
    `SELECT retention_days AS "retentionDays", updated_at AS "updatedAt"
     FROM organization_settings WHERE organization_id = $1`,
    [organizationId],
  );
  return Response.json(
    { settings: result.rows[0] ?? { retentionDays: 90, updatedAt: null } },
    { headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Invalid JSON body.");
  }
  if (!isJsonObject(body)) return apiError("Provide a JSON object.");
  const organizationId = await resolveOrganizationId(request, body);
  if (!organizationId) return apiError("Provide a valid organizationId.");
  const actor = await authorizeRequest(request, organizationId, ACTIONS.settingsManage);
  if (isResponse(actor)) return actor;
  const retentionDays = Number(body.retentionDays);
  if (!Number.isInteger(retentionDays) || retentionDays < 7 || retentionDays > 3650) {
    return apiError("Retention must be between 7 and 3,650 days.");
  }
  const result = await (await getPool()).query(
    `INSERT INTO organization_settings (organization_id, retention_days, updated_at)
     VALUES ($1, $2, now()) ON CONFLICT (organization_id)
     DO UPDATE SET retention_days = EXCLUDED.retention_days, updated_at = now()
     RETURNING retention_days AS "retentionDays", updated_at AS "updatedAt"`,
    [organizationId, retentionDays],
  );
  return Response.json({ settings: result.rows[0] }, { headers: NO_STORE_HEADERS });
}
