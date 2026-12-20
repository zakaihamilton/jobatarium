import { Button, Card, PageHeader } from "panel-frame-ui";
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
          description="Register local machines and set the handlers they can run."
        />
      </div>
      <div className="detail-grid">
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>{canManageWorkers ? "Register a worker" : "Registered workers"}</h2>
              <p>
                {canManageWorkers
                  ? "Credentials are scoped to this organization. Pairing codes expire after five minutes and work once."
                  : "View worker status and configured handlers for this organization."}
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
        {canManageWorkers ? (
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Connect Claude</h2>
                <p>Create a producer key for the MCP client.</p>
              </div>
            </div>
            <div className="panel-body">
              <p className="body-copy">
                The downloaded environment file contains a one-time key limited to{" "}
                <code>jobatarium:jobs:submit</code>. Save it privately as{" "}
                <code>.env.jobatarium-producer</code>. Connect your MCP client to{" "}
                <code>{`{JOBATARIUM_API_URL}/api/mcp?organizationId={JOBATARIUM_ORGANIZATION_ID}`}</code>{" "}
                and set its bearer token to <code>JOBATARIUM_PRODUCER_TOKEN</code>. Stepper runs as
                the worker and provides handlers for Jobatarium to execute.
              </p>
              <form action="/api/producer-keys" method="post">
                <input name="organizationId" type="hidden" value={organization.organizationId} />
                <Button type="submit" variant="secondary">
                  Create MCP key
                </Button>
              </form>
            </div>
          </Card>
        ) : null}
        <div className="page-stack">
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Run it locally</h2>
                <p>Pair the local worker with its one-time code.</p>
              </div>
            </div>
            <div className="panel-body">
              <ol className="steps-list">
                <li>Install Node.js 24.22.1 and pnpm.</li>
                <li>
                  Clone this repository and run <code>pnpm install</code>.
                </li>
                <li>
                  Download the handler template and save it as{" "}
                  <code>jobatarium.worker.template.json</code>.
                </li>
                <li>
                  Run <code>pnpm worker pair &lt;PAIRING_CODE&gt;</code>. The CLI redeems the code
                  directly and creates the private worker config.
                </li>
                <li>
                  Run <code>pnpm worker</code> on the machine that owns the local tools.
                </li>
              </ol>
            </div>
          </Card>
          <div className="callout">
            <strong>Safe execution model</strong>
            <br />
            The worker runs a handler name from its own config. The job payload cannot add shell
            commands, MCP servers, or model URLs.
          </div>
        </div>
      </div>
    </div>
  );
}
