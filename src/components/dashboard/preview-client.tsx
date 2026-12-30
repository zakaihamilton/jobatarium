"use client";

import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DashboardShell,
  PageHeader,
  ThemeControl,
  Tooltip,
} from "panel-frame-ui";
import { useState } from "react";
import { PreviewDropdown, PreviewToolbar } from "ui-preview-kit";
import { BrandMark } from "@/components/brand-mark";
import { StatusBadge } from "@/components/jobs/status-badge";

const screens = [
  { value: "overview", label: "Overview" },
  { value: "jobs", label: "Jobs" },
  { value: "detail", label: "Job detail" },
  { value: "workers", label: "Workers" },
];
const jobStates = [
  { value: "queued", label: "Queued" },
  { value: "running", label: "Running" },
  { value: "failed", label: "Failed" },
  { value: "succeeded", label: "Succeeded" },
  { value: "cancelled", label: "Cancelled" },
];

const sampleJobs = [
  {
    id: "7d2b0e31",
    handler: "ollama.generate",
    state: "running",
    worker: "studio-mac-mini",
    created: "2 min ago",
  },
  {
    id: "f19c4a08",
    handler: "pdf.extract",
    state: "running",
    worker: "studio-mac-mini",
    created: "4 min ago",
  },
  {
    id: "4e01ba72",
    handler: "mcp.notes.search",
    state: "queued",
    worker: "Any compatible",
    created: "8 min ago",
  },
  {
    id: "90a5c7f2",
    handler: "demo.echo",
    state: "succeeded",
    worker: "home-server",
    created: "12 min ago",
  },
  {
    id: "3c8d11e4",
    handler: "whisper.transcribe",
    state: "failed",
    worker: "gpu-workstation",
    created: "19 min ago",
  },
  {
    id: "a6b209d5",
    handler: "ollama.embed",
    state: "succeeded",
    worker: "home-server",
    created: "24 min ago",
  },
] as const;

const sampleWorkers = [
  { name: "studio-mac-mini", status: "active", capabilities: ["ollama.generate", "ollama.embed"] },
  { name: "home-server", status: "active", capabilities: ["demo.echo", "mcp.notes.search"] },
  { name: "gpu-workstation", status: "active", capabilities: ["whisper.transcribe"] },
  { name: "pdf-worker", status: "paused", capabilities: ["pdf.extract"] },
] as const;

type PreviewStatusFilter = "all" | "running" | "queued" | "succeeded" | "failed";

const filterTabs: Array<{
  key: PreviewStatusFilter;
  label: string;
  count: string;
  dotClass?: string;
}> = [
  { key: "all", label: "All", count: "248" },
  { key: "running", label: "Running", count: "3", dotClass: "is-accent" },
  { key: "queued", label: "Queued", count: "12", dotClass: "is-warning" },
  { key: "succeeded", label: "Succeeded", count: "218", dotClass: "is-success" },
  { key: "failed", label: "Failed", count: "15", dotClass: "is-danger" },
];

const sampleLogs = [
  { time: "15:01:08", level: "info", message: "Attempt 1 started for ollama.generate." },
  { time: "15:01:08", level: "info", message: "Downloading 1 input artifact." },
  { time: "15:01:09", level: "info", message: "Starting handler ollama.generate." },
  {
    time: "15:01:10",
    level: "info",
    message: "Sending a generation request to the local llama3.2 model.",
  },
];

const fixtures = {
  overview: {
    eyebrow: "Orchard Studio",
    title: "Overview",
    description: "A live view of the work moving through your local queue.",
    metrics: [
      ["Running now", "2"],
      ["Waiting", "1"],
      ["Succeeded", "218"],
      ["Failed", "15"],
      ["Average execution", "4m 32s"],
      ["Time remaining", "2m 14s"],
      ["Run status", "Queue run active"],
    ],
  },
  jobs: {
    eyebrow: "Queue",
    title: "Jobs",
    description: "Recent work from your local queue.",
    metrics: [
      ["Queued", "12"],
      ["Running", "3"],
      ["Succeeded", "218"],
      ["Failed", "15"],
    ],
  },
  detail: {
    eyebrow: "ollama.generate",
    title: "Job detail",
    description: "Generation · submitted 2 minutes ago.",
    metrics: [
      ["Status", "Running"],
      ["Attempt", "1 of 5"],
      ["Worker", "studio-mac-mini"],
      ["Lease", "38 seconds"],
    ],
  },
  workers: {
    eyebrow: "Execution",
    title: "Workers",
    description: "Registered local machines and the handlers they run.",
    metrics: [
      ["Connected", "4"],
      ["Queued", "12"],
      ["Lease", "60s"],
      ["Concurrency", "1"],
    ],
  },
};

const overviewMetricHelp: Record<string, string> = {
  "Running now": "Jobs a worker has claimed and is executing.",
  Waiting: "Jobs in the queue, including jobs waiting for a retry delay.",
  "Average execution":
    "Average time per completed job in this queue run. Retries count toward execution time; waiting between attempts does not.",
  "Time remaining":
    "Estimated remaining execution work: queued jobs use this run’s average; running jobs subtract current attempt elapsed time from that average. The work is divided evenly across online workers, with a floor at the longest running job estimate. Similar job durations are assumed; retry delays, worker compatibility, and uneven runtimes can change the actual time.",
  "Run status":
    "A run starts when a job enters a fully idle queue. The execution average resets when a new run starts.",
};

export function PreviewClient({ initialScreen = "overview" }: { initialScreen?: string }) {
  const [screen, setScreen] = useState(initialScreen);
  const [jobState, setJobState] = useState("running");
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<PreviewStatusFilter>("all");
  const fixture = fixtures[screen as keyof typeof fixtures];
  const metrics = fixture.metrics.map(([label, value]) =>
    screen === "detail" && label === "Status" ? [label, jobState] : [label, value],
  );
  const visibleJobs =
    statusFilter === "all" ? sampleJobs : sampleJobs.filter((job) => job.state === statusFilter);
  const attemptState = jobState === "queued" ? "failed" : jobState;
  const navigation = (
    <nav aria-label="Jobatarium preview pages" className="pf-sidebar-group">
      <p className="pf-sidebar-group-label">Execution</p>
      {screens.map((item) => (
        <a
          aria-current={screen === item.value ? "page" : undefined}
          className="pf-sidebar-link"
          data-active={screen === item.value ? "true" : undefined}
          href={`#${item.value}`}
          key={item.value}
          onClick={(event) => {
            event.preventDefault();
            setScreen(item.value);
          }}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );

  return (
    <div className="preview-page">
      <PreviewToolbar
        subtitle="Synthetic fixtures · local preview"
        note="Every row and interaction here is simulated. No API requests or data changes occur."
        utilities={<Badge tone="success">No login</Badge>}
      >
        <PreviewDropdown
          key={screen}
          label="Preview page"
          value={screen}
          options={screens}
          onSelect={setScreen}
        />
      </PreviewToolbar>
      <DashboardShell
        contentAsMain={false}
        brand={
          <span className="brand-lockup">
            <BrandMark className="brand-mark" />
            <span>Jobatarium</span>
          </span>
        }
        sidebarContext={
          <div className="org-picker-wrap">
            <span className="org-picker-label">WORKSPACE</span>
            <strong>Orchard Studio</strong>
            <small>Preview data only</small>
          </div>
        }
        navigation={navigation}
        sidebarFooter={<Badge tone="success">Synthetic preview</Badge>}
        toolbar={
          <div className="toolbar-inner">
            <span className="toolbar-org">Orchard Studio · Preview</span>
            <div className="toolbar-actions">
              <ThemeControl label="Theme" />
            </div>
          </div>
        }
      >
        <main className="preview-content" data-preview-screen={screen}>
          {screen === "detail" ? (
            <>
              <div className="page-header-row preview-detail-header">
                <PageHeader
                  eyebrow={fixture.eyebrow}
                  title={fixture.title}
                  description={fixture.description}
                />
                <div className="page-actions">
                  <StatusBadge status={jobState} />
                  {jobState === "failed" ? (
                    <Tooltip
                      content="Queue another attempt. Earlier logs stay available."
                      label="Retry job"
                      placement="bottom"
                    >
                      <Button variant="secondary" type="button">
                        Retry job
                      </Button>
                    </Tooltip>
                  ) : jobState === "queued" || jobState === "running" ? (
                    <Tooltip
                      content="Cancel a queued job or ask its worker to stop."
                      label="Stop job"
                      placement="bottom"
                      wrapperClassName="job-action-tooltip job-action-stop"
                    >
                      <Button
                        variant="secondary"
                        type="button"
                        onClick={() => setStopDialogOpen(true)}
                      >
                        Stop job
                      </Button>
                    </Tooltip>
                  ) : (
                    <Tooltip
                      content="Start a fresh run while keeping previous attempt logs."
                      label="Restart job"
                      placement="bottom"
                    >
                      <Button variant="secondary" type="button">
                        Restart job
                      </Button>
                    </Tooltip>
                  )}
                </div>
              </div>
              <div className="preview-metrics">
                {metrics.map(([label, value]) => (
                  <div key={label} className="preview-metric">
                    <small>{label}</small>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              <div className="detail-grid">
                <Card className="panel-card worker-logs-card">
                  <div className="panel-heading">
                    <div>
                      <h2>Worker logs</h2>
                      <p>Activity captured for each attempt</p>
                    </div>
                    <Tooltip
                      content="Logs are saved per attempt and sanitized before storage."
                      label="About worker logs"
                      placement="left"
                    >
                      <Badge>1 attempt</Badge>
                    </Tooltip>
                  </div>
                  <div className="worker-attempts">
                    <details className="worker-attempt" open>
                      <summary className="worker-attempt-summary">
                        <span className="worker-attempt-heading">
                          <strong>Attempt 1</strong>
                          <StatusBadge status={attemptState} />
                        </span>
                        <small>
                          Nov 30, 2026, 3:01 PM
                          {jobState === "running" ? " · in progress" : " · finished 3:01:45 PM"}
                        </small>
                        <span className="worker-log-count">4 entries</span>
                      </summary>
                      <div className="worker-log-content">
                        <ol className="worker-log-list">
                          {sampleLogs.map((log) => (
                            <li
                              className="worker-log-item"
                              key={`${log.time}-${log.level}-${log.message}`}
                            >
                              <time>{log.time}</time>
                              <span className={`worker-log-level ${log.level}`}>{log.level}</span>
                              <p>{log.message}</p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </details>
                  </div>
                </Card>
                <div className="page-stack">
                  <Card className="panel-card">
                    <div className="panel-heading">
                      <div>
                        <h2>Run details</h2>
                        <p>Current queue state</p>
                      </div>
                    </div>
                    <div className="panel-body">
                      <div className="preview-state-control">
                        <PreviewDropdown
                          key={jobState}
                          label="Synthetic job state"
                          value={jobState}
                          options={jobStates}
                          onSelect={setJobState}
                        />
                        <p className="preview-only-note">
                          The preview action is visual only and never sends a request.
                        </p>
                      </div>
                      <dl className="detail-list">
                        <dt>Status</dt>
                        <dd>
                          <StatusBadge status={jobState} />
                        </dd>
                        <dt>Attempts</dt>
                        <dd>1 of 5</dd>
                        <dt>Worker</dt>
                        <dd>studio-mac-mini</dd>
                        <dt>Lease</dt>
                        <dd>38 seconds</dd>
                      </dl>
                    </div>
                  </Card>
                </div>
              </div>
            </>
          ) : screen === "workers" ? (
            <div className="page-stack">
              <div className="page-header-row">
                <PageHeader
                  eyebrow={fixture.eyebrow}
                  title={fixture.title}
                  description="Local machines registered with this organization and the handlers they can run."
                />
              </div>
              <Card className="panel-card">
                <div className="panel-heading">
                  <div>
                    <h2>Registered workers</h2>
                    <p>{sampleWorkers.length} workers in this organization.</p>
                  </div>
                </div>
                <div className="panel-body worker-manager">
                  <p className="form-hint worker-control-hint">
                    Pause stops new claims while existing jobs finish. The worker resumes without a
                    restart; disable revokes its access.
                  </p>
                  <div className="worker-card-list">
                    {sampleWorkers.map((worker) => (
                      <article className="worker-row" key={worker.name}>
                        <div className="worker-row-main">
                          <div className="worker-title">
                            <strong>{worker.name}</strong>
                            <span className={`worker-state ${worker.status}`}>{worker.status}</span>
                          </div>
                          <div className="worker-capabilities">
                            {worker.capabilities.map((capability) => (
                              <code key={capability}>{capability}</code>
                            ))}
                          </div>
                          <small className="muted">Last seen Nov 30, 2026, 3:01 PM</small>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </Card>
            </div>
          ) : (
            <section className="workbench" aria-label={`${fixture.title} workbench`}>
              <header className="workbench-header">
                <div className="workbench-title-group">
                  <h1>{fixture.title}</h1>
                  <span className="workbench-live-dot">4 workers online</span>
                </div>
                <div className="page-actions">
                  <button
                    className="subtle-link"
                    onClick={() => setScreen("detail")}
                    style={{ background: "transparent", border: 0, cursor: "pointer", padding: 0 }}
                    type="button"
                  >
                    Inspect sample run →
                  </button>
                </div>
              </header>
              {screen === "overview" ? (
                <>
                  <div className="preview-metrics">
                    {metrics.map(([label, value]) => (
                      <div key={label} className="preview-metric">
                        <div className="preview-metric-label">
                          <small>{label}</small>
                          <Tooltip
                            content={overviewMetricHelp[label]}
                            label={label}
                            placement="top"
                            targetClassName="queue-section-info"
                          />
                        </div>
                        <strong>{value}</strong>
                      </div>
                    ))}
                  </div>
                  <section className="queue-preview-section" aria-label="Live queue job progress">
                    <div className="queue-preview-heading">
                      <div>
                        <span className="queue-dashboard-eyebrow">Live queue</span>
                        <h2>Job progress</h2>
                      </div>
                      <Tooltip
                        content="Active jobs show their state, elapsed time, assigned worker, and latest worker-reported phase or logs."
                        label="Job progress"
                        placement="top"
                        targetClassName="queue-section-info"
                      />
                    </div>
                    <div className="queue-preview-grid">
                      {sampleJobs
                        .filter((job) => job.state === "running" || job.state === "queued")
                        .map((job, index) => (
                          <article className={`queue-preview-card is-${job.state}`} key={job.id}>
                            <div className="queue-preview-card-top">
                              <span className={`status-inline is-${job.state}`}>{job.state}</span>
                              <span className="mono">{job.id}</span>
                            </div>
                            <h2>{job.handler}</h2>
                            <div className="queue-preview-details">
                              <span>
                                {job.state === "running"
                                  ? `${index + 2}m 18s executing`
                                  : "Waiting for a worker"}
                              </span>
                              <span>{job.worker}</span>
                            </div>
                            <p>
                              {job.state === "running"
                                ? index === 0
                                  ? "Starting handler; checking local model availability."
                                  : "Processing input and reporting worker progress."
                                : "Queued and ready for a compatible worker."}
                            </p>
                          </article>
                        ))}
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <div
                    className="telemetry-bar"
                    role="tablist"
                    aria-label="Filter sample jobs by state"
                  >
                    {filterTabs.map((tab) => (
                      <button
                        aria-selected={statusFilter === tab.key}
                        className="telemetry-item"
                        data-active={statusFilter === tab.key ? "true" : undefined}
                        key={tab.key}
                        onClick={() => setStatusFilter(tab.key)}
                        role="tab"
                        type="button"
                      >
                        {tab.dotClass ? (
                          <span aria-hidden="true" className={`telemetry-dot ${tab.dotClass}`} />
                        ) : null}
                        <span>{tab.label}</span>
                        <span className="telemetry-count">{tab.count}</span>
                      </button>
                    ))}
                  </div>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Job</th>
                          <th>Handler</th>
                          <th className="col-status">Status</th>
                          <th>Worker</th>
                          <th className="col-num">Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleJobs.map((job) => (
                          <tr key={job.id}>
                            <td>
                              <span className="mono">{job.id}</span>
                            </td>
                            <td>{job.handler}</td>
                            <td className="col-status">
                              <span className={`status-inline is-${job.state}`}>{job.state}</span>
                            </td>
                            <td>{job.worker}</td>
                            <td className="muted col-num">{job.created}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <footer className="workbench-footer">
                <span>
                  {screen === "overview"
                    ? "Live progress · 3 active jobs"
                    : `Showing ${visibleJobs.length} of ${sampleJobs.length} synthetic runs`}
                </span>
                <span className="mono">Orchard Studio · lease 60s</span>
              </footer>
            </section>
          )}
        </main>
      </DashboardShell>
      <ConfirmDialog
        open={stopDialogOpen}
        onOpenChange={setStopDialogOpen}
        title={jobState === "queued" ? "Cancel queued job?" : "Stop running job?"}
        description={
          jobState === "queued"
            ? "This will cancel the sample job before a worker starts it."
            : "This asks the sample worker to stop its attempt. The preview is synthetic and no request is sent."
        }
        confirmLabel={jobState === "queued" ? "Cancel job" : "Stop job"}
        cancelLabel="Keep job"
        onConfirm={() => {
          setStopDialogOpen(false);
          setJobState("cancelled");
        }}
      />
    </div>
  );
}
