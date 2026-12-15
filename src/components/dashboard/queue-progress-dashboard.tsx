"use client";

import Link from "next/link";
import { Tooltip } from "panel-frame-ui";
import { useEffect, useState } from "react";
import { QueueAutoRefresh } from "@/components/dashboard/queue-auto-refresh";
import { StatusBadge } from "@/components/jobs/status-badge";
import type { QueueOverviewJob } from "@/lib/queue-overview";

type QueueOverview = {
  queueRunId: string | null;
  queueRunStartedAt: string | null;
  averageExecutionMs: number | null;
  completedJobs: number;
  queuedJobs: number;
  runningJobs: number;
  succeededJobs: number;
  failedJobs: number;
  jobs: QueueOverviewJob[];
};

function SectionInfo({ label, content }: { label: string; content: string }) {
  return (
    <Tooltip content={content} label={label} placement="top" targetClassName="queue-section-info" />
  );
}

function formatDuration(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${remainingSeconds}s`;
  return `${remainingSeconds}s`;
}

function elapsed(startedAt: string | null, now: number) {
  return startedAt ? formatDuration(now - Date.parse(startedAt)) : null;
}

function estimateRemainingMs({
  averageExecutionMs,
  queuedJobs,
  runningJobs,
  jobs,
  activeWorkers,
  now,
}: {
  averageExecutionMs: number;
  queuedJobs: number;
  runningJobs: number;
  jobs: QueueOverviewJob[];
  activeWorkers: number;
  now: number;
}) {
  const running = jobs.filter((job) => job.state === "running");
  const remainingByJob = running.map((job) => {
    const startedAt = job.currentAttemptStartedAt ? Date.parse(job.currentAttemptStartedAt) : NaN;
    const attemptElapsedMs = Number.isFinite(startedAt) ? Math.max(0, now - startedAt) : 0;
    return Math.max(0, averageExecutionMs - attemptElapsedMs);
  });

  const unlistedRunningJobs = Math.max(0, runningJobs - running.length);
  const totalRemainingWorkMs =
    queuedJobs * averageExecutionMs +
    unlistedRunningJobs * averageExecutionMs +
    remainingByJob.reduce((total, remaining) => total + remaining, 0);
  const longestRunningEstimate = Math.max(
    unlistedRunningJobs > 0 ? averageExecutionMs : 0,
    ...remainingByJob,
  );
  return Math.max(longestRunningEstimate, totalRemainingWorkMs / activeWorkers);
}

function formatRunStart(startedAt: string) {
  return `${new Date(startedAt).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function readProgress(progress: Record<string, unknown> | null) {
  const phase = typeof progress?.phase === "string" ? progress.phase : null;
  const logs = Array.isArray(progress?.logs)
    ? progress.logs.filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" && entry !== null && !Array.isArray(entry),
      )
    : [];
  return { phase, logs: logs.slice(-2).reverse() };
}

export function QueueProgressDashboard({
  overview,
  activeWorkers,
  serverNow,
}: {
  overview: QueueOverview;
  activeWorkers: number;
  serverNow: number;
}) {
  const [now, setNow] = useState(serverNow);
  const hasActiveJobs = overview.queuedJobs > 0 || overview.runningJobs > 0;
  const displayNow = now || serverNow;

  useEffect(() => {
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  const average = overview.averageExecutionMs;
  const averageLabel =
    average === null ? (overview.queueRunId ? "Collecting" : "—") : formatDuration(average);
  const activeJobs = overview.queuedJobs + overview.runningJobs;
  const remainingMs =
    average !== null && activeWorkers > 0 && activeJobs > 0
      ? estimateRemainingMs({
          averageExecutionMs: average,
          queuedJobs: overview.queuedJobs,
          runningJobs: overview.runningJobs,
          jobs: overview.jobs,
          activeWorkers,
          now: displayNow,
        })
      : null;
  const remainingLabel =
    activeJobs === 0
      ? "—"
      : activeWorkers === 0
        ? "Waiting"
        : remainingMs === null
          ? "Collecting"
          : formatDuration(remainingMs);
  const runLabel = hasActiveJobs
    ? "Queue run active"
    : overview.queueRunId
      ? "Last queue run"
      : "No queue run yet";

  return (
    <div className="page-stack queue-dashboard">
      <QueueAutoRefresh hasActiveJobs={hasActiveJobs} />
      <header className="queue-dashboard-header">
        <div>
          <span className="queue-dashboard-eyebrow">Queue operations</span>
          <h1>Overview</h1>
          <p>Live progress across submitted work and recent execution pace.</p>
        </div>
        <div className="page-actions">
          <Link className="primary-link" href="/jobs/new">
            Submit job <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>

      <section className="queue-summary" aria-label="Queue health">
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Running now</span>
            <SectionInfo
              label="Running now"
              content="Jobs a worker has claimed and is executing."
            />
          </span>
          <strong>{overview.runningJobs}</strong>
          <small>
            {activeWorkers} {activeWorkers === 1 ? "worker" : "workers"} online
          </small>
        </div>
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Waiting</span>
            <SectionInfo
              label="Waiting"
              content="Jobs in the queue, including jobs waiting for a retry delay."
            />
          </span>
          <strong>{overview.queuedJobs}</strong>
          <small>Jobs ready for a worker</small>
        </div>
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Succeeded</span>
            <SectionInfo label="Succeeded" content="Jobs that completed successfully." />
          </span>
          <strong>{overview.succeededJobs}</strong>
          <small>Completed successfully</small>
        </div>
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Failed</span>
            <SectionInfo label="Failed" content="Jobs that finished after an error." />
          </span>
          <strong>{overview.failedJobs}</strong>
          <small>Finished with an error</small>
        </div>
        <div className="queue-summary-item queue-summary-average">
          <span className="queue-summary-label">
            <span>Average execution</span>
            <SectionInfo
              label="Average execution"
              content="Average time per completed job in this queue run. Retries count toward execution time; waiting between attempts does not."
            />
          </span>
          <strong>{averageLabel}</strong>
          <small>
            {average === null
              ? overview.queueRunId
                ? "A completed job will establish this run’s average"
                : "Starts after the first queue run completes a job"
              : `Across ${overview.completedJobs} completed ${overview.completedJobs === 1 ? "job" : "jobs"} in this queue run`}
          </small>
        </div>
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Time remaining</span>
            <SectionInfo
              label="Time remaining"
              content="Estimated remaining execution work: queued jobs use this run’s average; running jobs subtract current attempt elapsed time from that average. The work is divided evenly across online workers, with a floor at the longest running job estimate. Similar job durations are assumed; retry delays, worker compatibility, and uneven runtimes can change the actual time."
            />
          </span>
          <strong>{remainingLabel}</strong>
          <small>
            {activeJobs === 0
              ? "No active jobs"
              : activeWorkers === 0
                ? "Waiting for a worker to come online"
                : remainingMs === null
                  ? "A completed job will establish this run’s average"
                  : `Adjusted for running time · ${activeWorkers} ${activeWorkers === 1 ? "worker" : "workers"} online`}
          </small>
        </div>
        <div className="queue-summary-item">
          <span className="queue-summary-label">
            <span>Run status</span>
            <SectionInfo
              label="Run status"
              content="A run starts when a job enters a fully idle queue. The execution average resets when a new run starts."
            />
          </span>
          <strong className="queue-run-status">{runLabel}</strong>
          <small>
            {overview.queueRunStartedAt
              ? `Started ${formatRunStart(overview.queueRunStartedAt)}`
              : "A run starts when a job enters an idle queue"}
          </small>
        </div>
      </section>

      <section className="queue-progress-section" aria-labelledby="queue-progress-title">
        <div className="queue-section-heading">
          <div>
            <span className="queue-dashboard-eyebrow">Live queue</span>
            <h2 id="queue-progress-title">Job progress</h2>
          </div>
          <div className="queue-section-actions">
            <Link className="subtle-link" href="/jobs">
              Browse all jobs →
            </Link>
            <SectionInfo
              label="Job progress"
              content="Active jobs show their state, elapsed time, assigned worker, and latest worker-reported phase or logs."
            />
          </div>
        </div>

        {overview.jobs.length ? (
          <div className="queue-job-grid">
            {overview.jobs.map((job) => {
              const progress = readProgress(job.progress);
              const running = job.state === "running";
              const age = running
                ? elapsed(job.currentAttemptStartedAt, displayNow)
                : elapsed(job.updatedAt, displayNow);
              return (
                <article className={`queue-job-card is-${job.state}`} key={job.id}>
                  <div className="queue-job-topline">
                    <StatusBadge status={job.state} />
                    <Link className="mono" href={`/jobs/${job.id}`}>
                      {job.id.slice(0, 8)}
                    </Link>
                  </div>
                  <h3>{job.handler}</h3>
                  <div className="queue-job-details">
                    <div>
                      <span>{running ? "Executing" : "In queue"}</span>
                      <strong>{age ?? "Starting…"}</strong>
                    </div>
                    <div>
                      <span>{running ? "Worker" : "Assignment"}</span>
                      <strong>
                        {running ? (job.workerName ?? "Worker starting") : "Waiting for a worker"}
                      </strong>
                    </div>
                  </div>
                  <div className="queue-job-activity">
                    <span className="queue-activity-label">Latest activity</span>
                    {progress.logs.length ? (
                      <ul>
                        {progress.logs.map((entry) => (
                          <li
                            key={`${String(entry.timestamp)}-${String(entry.level)}-${String(entry.message)}`}
                          >
                            <span>{typeof entry.level === "string" ? entry.level : "info"}</span>
                            <p>
                              {typeof entry.message === "string"
                                ? entry.message
                                : "Worker reported progress."}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>
                        {progress.phase
                          ? `Phase: ${progress.phase}`
                          : running
                            ? "Waiting for the worker’s first progress report."
                            : "Waiting for a compatible worker to claim this job."}
                      </p>
                    )}
                    {progress.phase && progress.logs.length ? (
                      <small>Phase: {progress.phase}</small>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="queue-empty-state">
            <span aria-hidden="true" className="queue-empty-mark">
              ✓
            </span>
            <div>
              <h3>The queue is clear</h3>
              <p>When a job is submitted, its progress and execution time will appear here.</p>
            </div>
            <Link className="subtle-link" href="/jobs/new">
              Submit the next job →
            </Link>
          </div>
        )}
        {overview.jobs.length < overview.queuedJobs + overview.runningJobs ? (
          <p className="queue-more-note">
            Showing {overview.jobs.length} of {overview.queuedJobs + overview.runningJobs} active
            jobs.
          </p>
        ) : null}
      </section>

    </div>
  );
}
