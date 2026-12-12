import Link from "next/link";
import { Badge, Card, PageHeader } from "panel-frame-ui";
import { StatusBadge } from "@/components/jobs/status-badge";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { getJobSourceKey, listJobs } from "@/lib/jobs";

export const metadata = { title: "Overview" };

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <Card className="stat-card">
      <p>{label}</p>
      <strong>{value.toLocaleString()}</strong>
      <div className="stat-caption">{detail}</div>
    </Card>
  );
}

export default async function OverviewPage() {
  const { organization } = await requireDashboardContext();
  const pool = await getPool();
  const counts = await pool.query<{ state: string; count: number }>(
    `SELECT state, count(*)::int AS count FROM jobs WHERE organization_id = $1 GROUP BY state`,
    [organization.organizationId],
  );
  const workers = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM workers WHERE organization_id = $1 AND status = 'active'`,
    [organization.organizationId],
  );
  const recent = await listJobs(pool, organization.organizationId, { limit: 8 });
  const byState = Object.fromEntries(counts.rows.map((item) => [item.state, item.count]));
  const total = counts.rows.reduce((sum, item) => sum + item.count, 0);
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow={organization.organizationName}
          title="Overview"
          description="A live view of the work moving through your local queue."
        />
        <div className="page-actions">
          <Link className="primary-link" href="/jobs/new">
            Submit a job <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
      <div className="stats-grid">
        <Metric label="Jobs submitted" value={total} detail="Across this organization" />
        <Metric label="Queued" value={byState.queued ?? 0} detail="Ready for a compatible worker" />
        <Metric label="Running" value={byState.running ?? 0} detail="Currently leased to workers" />
        <Metric
          label="Active workers"
          value={workers.rows[0]?.count ?? 0}
          detail="Connected to this queue"
        />
      </div>
      <Card className="panel-card">
        <div className="panel-heading">
          <div>
            <h2>Recent jobs</h2>
            <p>Latest activity across the organization</p>
          </div>
          <Link href="/jobs" className="subtle-link">
            View all jobs →
          </Link>
        </div>
        {recent.jobs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Handler</th>
                  <th>Source key</th>
                  <th>Status</th>
                  <th>Attempt</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {recent.jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <Link className="mono" href={`/jobs/${job.id}`}>
                        {job.id.slice(0, 8)}
                      </Link>
                    </td>
                    <td>{job.handler}</td>
                    <td>
                      <code className="mono">{getJobSourceKey(job.payload) ?? "—"}</code>
                    </td>
                    <td>
                      <StatusBadge status={job.state} />
                    </td>
                    <td>
                      {job.attemptCount}/{job.maxAttempts}
                    </td>
                    <td className="muted">{new Date(job.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-note">
            No jobs yet. Submit your first job to start a local queue.
          </div>
        )}
      </Card>
      <div className="quick-note">
        <Badge tone="accent">Local first</Badge>
        <span>
          Jobs stay in your organization’s queue. Only registered workers with a matching handler
          can claim them.
        </span>
        <Link href="/workers">Set up a worker →</Link>
      </div>
    </div>
  );
}
