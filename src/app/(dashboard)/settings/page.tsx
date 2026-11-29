import { Card, PageHeader } from "panel-frame-ui";
import { RetentionForm } from "@/components/dashboard/retention-form";
import { getPool } from "@/db";
import { ACTIONS } from "@/lib/actions";
import { requireDashboardContext } from "@/lib/dashboard-context";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { organization } = await requireDashboardContext(ACTIONS.settingsManage);
  const result = await (await getPool()).query(
    `SELECT retention_days AS "retentionDays" FROM organization_settings WHERE organization_id = $1`,
    [organization.organizationId],
  );
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow="Organization"
          title="Settings"
          description="Control how long completed job history and files remain available."
        />
      </div>
      <div className="settings-layout">
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>Data retention</h2>
              <p>Applies to all jobs in {organization.organizationName}.</p>
            </div>
          </div>
          <div className="panel-body">
            <RetentionForm
              organizationId={organization.organizationId}
              initialDays={result.rows[0]?.retentionDays ?? 90}
            />
          </div>
        </Card>
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>Queue defaults</h2>
              <p>Current worker lease policy</p>
            </div>
          </div>
          <div className="panel-body">
            <dl className="detail-list">
              <dt>Automatic attempts</dt>
              <dd>5 per run</dd>
              <dt>Retry delay</dt>
              <dd>5 seconds, doubling up to 5 minutes</dd>
              <dt>Lease duration</dt>
              <dd>60 seconds by default</dd>
              <dt>Heartbeat interval</dt>
              <dd>20 seconds by default</dd>
              <dt>Artifact limit</dt>
              <dd>1 GB per file</dd>
            </dl>
          </div>
        </Card>
      </div>
    </div>
  );
}
