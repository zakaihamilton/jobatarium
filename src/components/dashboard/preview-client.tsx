"use client";

import {
  Badge,
  Button,
  Card,
  DashboardShell,
  PageHeader,
  ThemeControl,
  Tooltip,
} from "panel-frame-ui";
import type { ReactNode } from "react";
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
      ["Jobs submitted", "248"],
      ["Queued", "12"],
      ["Running", "3"],
      ["Active workers", "4"],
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

export function PreviewClient({ productSwitcher }: { productSwitcher: ReactNode }) {
  const [screen, setScreen] = useState("overview");
  const [jobState, setJobState] = useState("running");
  const fixture = fixtures[screen as keyof typeof fixtures];
  const metrics = fixture.metrics.map(([label, value]) =>
    screen === "detail" && label === "Status" ? [label, jobState] : [label, value],
  );
  const attemptState = jobState === "queued" ? "failed" : jobState;
  const navigation = (
    <nav aria-label="Jobatarium preview pages" className="pf-sidebar-group">
      <p className="pf-sidebar-group-label">Execution</p>
      {screens.map((item) => (
        <button
          aria-pressed={screen === item.value}
          className="pf-sidebar-link"
          data-active={screen === item.value ? "true" : undefined}
          key={item.value}
          onClick={() => setScreen(item.value)}
          type="button"
        >
          {item.label}
        </button>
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
        productSwitcher={productSwitcher}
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
        <main className="preview-content">
          {screen === "detail" ? (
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
                    <Button variant="secondary" type="button">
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
          ) : (
            <PageHeader
              eyebrow={fixture.eyebrow}
              title={fixture.title}
              description={fixture.description}
            />
          )}
          <div className="preview-metrics">
            {metrics.map(([label, value]) => (
              <div key={label} className="preview-metric">
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          {screen === "detail" ? (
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
          ) : (
            <Card className="panel-card">
              <div className="panel-heading">
                <div>
                  <h2>Recent jobs</h2>
                  <p>Example rows for layout review</p>
                </div>
                <Badge tone="accent">Sample data</Badge>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Handler</th>
                      <th>Status</th>
                      <th>Worker</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <span className="mono">7d2b0e31</span>
                      </td>
                      <td>ollama.generate</td>
                      <td>
                        <Badge tone="accent">running</Badge>
                      </td>
                      <td>studio-mac-mini</td>
                      <td className="muted">2 min ago</td>
                    </tr>
                    <tr>
                      <td>
                        <span className="mono">90a5c7f2</span>
                      </td>
                      <td>demo.echo</td>
                      <td>
                        <Badge tone="success">succeeded</Badge>
                      </td>
                      <td>home-server</td>
                      <td className="muted">8 min ago</td>
                    </tr>
                    <tr>
                      <td>
                        <span className="mono">4e01ba72</span>
                      </td>
                      <td>mcp.notes.search</td>
                      <td>
                        <Badge tone="warning">queued</Badge>
                      </td>
                      <td>Any compatible</td>
                      <td className="muted">12 min ago</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </main>
      </DashboardShell>
    </div>
  );
}
