import Link from "next/link";
import { StatusBadge } from "@/components/jobs/status-badge";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { getJobSourceKey, listJobs } from "@/lib/jobs";

export const metadata = { title: "Overview" };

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
  const recent = await listJobs(pool, organization.organizationId, { limit: 12 });
  const byState = Object.fromEntries(counts.rows.map((item) => [item.state, item.count]));
  const total = counts.rows.reduce((sum, item) => sum + item.count, 0);
  const activeWorkers = workers.rows[0]?.count ?? 0;

  return (
    <div className="page-stack">
      <section className="workbench" aria-label="Queue overview">
        <header className="workbench-header">
          <div className="workbench-title-group">
            <h1>Overview</h1>
            <span className="workbench-live-dot">
              {activeWorkers} {activeWorkers === 1 ? "worker" : "workers"} online
            </span>
          </div>
          <div className="page-actions">
            <Link className="primary-link" href="/jobs/new">
              Submit job <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </header>
        <nav className="telemetry-bar" aria-label="Queue state filters">
          <Link className="telemetry-item" data-active="true" href="/jobs">
            <span>All</span>
            <span className="telemetry-count">{total.toLocaleString()}</span>
          </Link>
          <Link className="telemetry-item" href="/jobs?state=running">
            <span aria-hidden="true" className="telemetry-dot is-accent" />
            <span>Running</span>
            <span className="telemetry-count">{(byState.running ?? 0).toLocaleString()}</span>
          </Link>
          <Link className="telemetry-item" href="/jobs?state=queued">
            <span aria-hidden="true" className="telemetry-dot is-warning" />
            <span>Queued</span>
            <span className="telemetry-count">{(byState.queued ?? 0).toLocaleString()}</span>
          </Link>
          <Link className="telemetry-item" href="/jobs?state=succeeded">
            <span aria-hidden="true" className="telemetry-dot is-success" />
            <span>Succeeded</span>
            <span className="telemetry-count">{(byState.succeeded ?? 0).toLocaleString()}</span>
          </Link>
          <Link className="telemetry-item" href="/jobs?state=failed">
            <span aria-hidden="true" className="telemetry-dot is-danger" />
            <span>Failed</span>
            <span className="telemetry-count">{(byState.failed ?? 0).toLocaleString()}</span>
          </Link>
        </nav>
        {recent.jobs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Handler</th>
                  <th>Source key</th>
                  <th className="col-status">Status</th>
                  <th className="col-num">Attempt</th>
                  <th className="col-num">Submitted</th>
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
                    <td className="col-status">
                      <StatusBadge status={job.state} />
                    </td>
                    <td className="col-num">
                      {job.attemptCount}/{job.maxAttempts}
                    </td>
                    <td className="muted col-num">{new Date(job.createdAt).toLocaleString()}</td>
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
        <footer className="workbench-footer">
          <span>{organization.organizationName}</span>
          <div className="workbench-footer-links">
            <Link href="/jobs" className="subtle-link">
              View all jobs →
            </Link>
            <Link href="/workers" className="subtle-link">
              Workers →
            </Link>
          </div>
        </footer>
      </section>
    </div>
  );
}
