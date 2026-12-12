import Link from "next/link";
import { Card, PageHeader } from "panel-frame-ui";
import { StatusBadge } from "@/components/jobs/status-badge";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";
import { getJobSourceKey, type JobState, listJobs } from "@/lib/jobs";

export const metadata = { title: "Jobs" };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ organization }, params] = await Promise.all([requireDashboardContext(), searchParams]);
  const rawState = Array.isArray(params.state) ? params.state[0] : params.state;
  const state: JobState | undefined = [
    "queued",
    "running",
    "succeeded",
    "failed",
    "cancelled",
  ].includes(rawState ?? "")
    ? (rawState as JobState)
    : undefined;
  const result = await listJobs(await getPool(), organization.organizationId, {
    state,
    limit: 100,
  });
  const filters = ["all", "queued", "running", "succeeded", "failed", "cancelled"];
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow="Queue"
          title="Jobs"
          description="Submit work, inspect attempts, and follow results from your local workers."
        />
        <div className="page-actions">
          <Link className="primary-link" href="/jobs/new">
            New job <span aria-hidden="true">+</span>
          </Link>
        </div>
      </div>
      <Card className="panel-card">
        <div className="filters-row">
          <nav className="filter-links" aria-label="Filter jobs">
            {filters.map((filter) => (
              <Link
                key={filter}
                href={filter === "all" ? "/jobs" : `/jobs?state=${filter}`}
                className="filter-link"
                aria-current={(state ?? "all") === filter ? "page" : undefined}
              >
                {filter === "all" ? "All jobs" : filter}
              </Link>
            ))}
          </nav>
          <small className="muted">Showing up to 100 recent jobs</small>
        </div>
        {result.jobs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Handler</th>
                  <th>Source key</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Created</th>
                  <th>Finished</th>
                </tr>
              </thead>
              <tbody>
                {result.jobs.map((job) => (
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
                    <td className="muted">
                      {job.finishedAt ? new Date(job.finishedAt).toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-note">Nothing in this queue yet.</div>
        )}
      </Card>
    </div>
  );
}
