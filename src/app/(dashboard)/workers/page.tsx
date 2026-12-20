import Link from "next/link";
import { Card, PageHeader } from "panel-frame-ui";
import { WorkerManager } from "@/components/workers/worker-manager";
import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { authorizeServiceCall } from "@/lib/perminister";
import { isResponse } from "@/lib/route-auth";

export const metadata = { title: "Workers" };

export default async function WorkersPage() {
  const { session, organization } = await requireDashboardContext();
  const manageAccess = await authorizeServiceCall(
    session.token,
    organization.organizationId,
    ACTIONS.workersManage,
  );
  const canManageWorkers = !isResponse(manageAccess);
  const result = await (await getPool()).query(
    `SELECT id, name, status, capabilities, last_seen_at AS "lastSeenAt"
     FROM workers WHERE organization_id = $1 ORDER BY created_at DESC`,
    [organization.organizationId],
  );
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow="Execution"
          title="Workers"
          description="Local machines registered with this organization and the handlers they can run."
        />
        {canManageWorkers ? (
          <div className="page-actions">
            <Link className="primary-link" href="/workers/new">
              Register worker <span aria-hidden="true">+</span>
            </Link>
          </div>
        ) : null}
      </div>
      <Card className="panel-card">
        <div className="panel-heading">
          <div>
            <h2>Registered workers</h2>
            <p>
              {result.rows.length} {result.rows.length === 1 ? "worker" : "workers"} in this
              organization.
            </p>
          </div>
        </div>
        <div className="panel-body">
          <WorkerManager
            organizationId={organization.organizationId}
            initialWorkers={result.rows}
            canManageWorkers={canManageWorkers}
          />
        </div>
      </Card>
    </div>
  );
}
