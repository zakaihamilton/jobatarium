import { Card, PageHeader } from "panel-frame-ui";
import { WorkerManager } from "@/components/workers/worker-manager";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";

export const metadata = { title: "Workers" };

export default async function WorkersPage() {
  const { organization } = await requireDashboardContext();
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
              <h2>Register a worker</h2>
              <p>Credentials are scoped to this organization and shown once.</p>
            </div>
          </div>
          <div className="panel-body">
            <WorkerManager
              organizationId={organization.organizationId}
              initialWorkers={result.rows}
            />
          </div>
        </Card>
        <div className="page-stack">
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Run it locally</h2>
                <p>After saving the worker config.</p>
              </div>
            </div>
            <div className="panel-body">
              <ol className="steps-list">
                <li>Install Node.js 24.22.1 and pnpm.</li>
                <li>
                  Clone this repository and run <code>pnpm install</code>.
                </li>
                <li>
                  Save the downloaded file as <code>jobatarium.worker.json</code>.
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
