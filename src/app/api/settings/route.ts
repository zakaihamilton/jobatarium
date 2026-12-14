import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { apiError, NO_STORE_HEADERS, readJsonObject } from "@/lib/api-response";
import { authorizeRequest } from "@/lib/perminister";
import { authorizeOrganizationRequest, isResponse, resolveOrganizationId } from "@/lib/route-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authorization = await authorizeOrganizationRequest(request, ACTIONS.jobsRead);
  if (isResponse(authorization)) return authorization;
  const { organizationId } = authorization;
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
  const body = await readJsonObject(request, { maxBytes: 8 * 1024 });
  if (isResponse(body)) return body;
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
