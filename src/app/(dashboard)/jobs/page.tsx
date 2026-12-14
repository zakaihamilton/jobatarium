import Link from "next/link";
import { Card, PageHeader } from "panel-frame-ui";
import { QueueAutoRefresh } from "@/components/dashboard/queue-auto-refresh";
import { CellTooltip } from "@/components/jobs/cell-tooltip";
import { StatusBadge } from "@/components/jobs/status-badge";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";
import {
  getJobSourceKey,
  type JobSortField,
  type JobState,
  listJobs,
  type SortDirection,
} from "@/lib/jobs";

export const metadata = { title: "Jobs" };

const sortColumns: { key: JobSortField; label: string; className?: string }[] = [
  { key: "id", label: "Job" },
  { key: "handler", label: "Handler" },
  { key: "sourceKey", label: "Source key" },
  { key: "state", label: "Status", className: "col-status" },
  { key: "attemptCount", label: "Attempts", className: "col-num" },
  { key: "createdAt", label: "Created", className: "col-num col-datetime" },
  { key: "finishedAt", label: "Finished", className: "col-num col-datetime" },
];

function isJobSortField(value: string | undefined): value is JobSortField {
  return sortColumns.some((column) => column.key === value);
}

function jobsHref(state: JobState | undefined, sort: JobSortField, direction: SortDirection) {
  const query = new URLSearchParams();
  if (state) query.set("state", state);
  query.set("sort", sort);
  query.set("direction", direction);
  return `/jobs?${query.toString()}`;
}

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
  const rawSort = Array.isArray(params.sort) ? params.sort[0] : params.sort;
  const hasValidSort = isJobSortField(rawSort);
  const sort: JobSortField = hasValidSort ? rawSort : "createdAt";
  const rawDirection = Array.isArray(params.direction) ? params.direction[0] : params.direction;
  const defaultDirection: SortDirection = sort === "createdAt" ? "desc" : "asc";
  const direction: SortDirection =
    hasValidSort && (rawDirection === "asc" || rawDirection === "desc")
      ? rawDirection
      : defaultDirection;
  const pool = await getPool();
  const [result, activeJobs] = await Promise.all([
    listJobs(pool, organization.organizationId, {
      state,
      limit: 100,
      sort,
      direction,
    }),
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM jobs WHERE organization_id = $1 AND state IN ('queued', 'running')`,
      [organization.organizationId],
    ),
  ]);
  const filters = ["all", "queued", "running", "succeeded", "failed", "cancelled"];
  return (
    <div className="page-stack">
      <QueueAutoRefresh hasActiveJobs={(activeJobs.rows[0]?.count ?? 0) > 0} />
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
                href={jobsHref(
                  filter === "all" ? undefined : (filter as JobState),
                  sort,
                  direction,
                )}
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
            <table className="data-table jobs-table">
              <colgroup>
                <col className="jobs-col-id" />
                <col className="jobs-col-handler" />
                <col className="jobs-col-source-key" />
                <col className="jobs-col-status" />
                <col className="jobs-col-attempts" />
                <col className="jobs-col-created" />
                <col className="jobs-col-finished" />
              </colgroup>
              <thead>
                <tr>
                  {sortColumns.map((column) => {
                    const active = sort === column.key;
                    const nextDirection: SortDirection = active
                      ? direction === "asc"
                        ? "desc"
                        : "asc"
                      : "asc";
                    return (
                      <th
                        aria-sort={
                          active ? (direction === "asc" ? "ascending" : "descending") : undefined
                        }
                        className={column.className}
                        key={column.key}
                      >
                        <Link
                          aria-label={`Sort by ${column.label} ${nextDirection === "asc" ? "ascending" : "descending"}`}
                          className="sort-link"
                          href={jobsHref(state, column.key, nextDirection)}
                        >
                          {column.label}
                          <span aria-hidden="true" className="sort-indicator">
                            {active ? (direction === "asc" ? "↑" : "↓") : "↕"}
                          </span>
                        </Link>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {result.jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <Link
                        aria-label={`Open job ${job.id}`}
                        className="mono"
                        href={`/jobs/${job.id}`}
                      >
                        <CellTooltip text={job.id.slice(0, 8)} tooltipText={job.id} />
                      </Link>
                    </td>
                    <td>
                      <CellTooltip text={job.handler} />
                    </td>
                    <td>
                      <code className="mono">
                        <CellTooltip text={getJobSourceKey(job.payload) ?? "—"} />
                      </code>
                    </td>
                    <td className="col-status">
                      <StatusBadge status={job.state} />
                    </td>
                    <td className="col-num">
                      {job.attemptCount}/{job.maxAttempts}
                    </td>
                    <td className="muted col-num col-datetime">
                      <CellTooltip text={new Date(job.createdAt).toLocaleString()} />
                    </td>
                    <td className="muted col-num col-datetime">
                      <CellTooltip
                        text={job.finishedAt ? new Date(job.finishedAt).toLocaleString() : "—"}
                      />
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
