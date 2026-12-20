import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, PageHeader } from "panel-frame-ui";
import { WorkerRegistrationForm } from "@/components/workers/worker-registration-form";
import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { authorizeServiceCall } from "@/lib/perminister";
import { isResponse } from "@/lib/route-auth";

export const metadata = { title: "Worker setup" };

export default async function NewWorkerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ session, organization }, params] = await Promise.all([
    requireDashboardContext(),
    searchParams,
  ]);
  const manageAccess = await authorizeServiceCall(
    session.token,
    organization.organizationId,
    ACTIONS.workersManage,
  );
  const canManageWorkers = !isResponse(manageAccess);
  const rotateValue = Array.isArray(params.rotate) ? params.rotate[0] : params.rotate;
  let rotateWorker: { id: string; name: string } | null = null;
  if (rotateValue) {
    if (!canManageWorkers || !/^[0-9a-f-]{36}$/i.test(rotateValue)) notFound();
    const result = await (await getPool()).query(
      `SELECT id, name FROM workers
       WHERE id = $1 AND organization_id = $2 AND status IN ('active', 'paused')`,
      [rotateValue, organization.organizationId],
    );
    rotateWorker = result.rows[0] ?? null;
    if (!rotateWorker) notFound();
  }
  const rotating = Boolean(rotateWorker);
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow="Execution"
          title={rotating ? "Rotate worker key" : "Register a worker"}
          description={
            rotating
              ? "Pair the replacement credential with the local worker, then restart it."
              : "Set up a local machine and pair it with this organization."
          }
        />
        <Link className="subtle-link" href="/workers">
          ← Back to workers
        </Link>
      </div>
      <div className="detail-grid">
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>{rotating ? "Replace worker credential" : "Worker configuration"}</h2>
              <p>
                {canManageWorkers
                  ? "Pairing codes expire after five minutes and work once."
                  : "Only an organization admin can register workers or manage credentials."}
              </p>
            </div>
          </div>
          <div className="panel-body">
            {canManageWorkers ? (
              <WorkerRegistrationForm
                organizationId={organization.organizationId}
                rotateWorker={rotateWorker}
              />
            ) : (
              <p className="body-copy">Ask an organization admin to register or rotate a worker.</p>
            )}
          </div>
        </Card>
        <div className="page-stack">
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Run it locally</h2>
                <p>Pair the worker with its one-time code.</p>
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
                  and set its bearer token to <code>JOBATARIUM_PRODUCER_TOKEN</code>. Stepper runs
                  as the worker and provides handlers for Jobatarium to execute.
                </p>
                <form action="/api/producer-keys" method="post">
                  <input name="organizationId" type="hidden" value={organization.organizationId} />
                  <Button variant="secondary" type="submit">
                    Create MCP key
                  </Button>
                </form>
              </div>
            </Card>
          ) : null}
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
