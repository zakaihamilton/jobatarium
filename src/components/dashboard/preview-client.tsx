"use client";

import { Badge, Card, PageHeader } from "panel-frame-ui";
import { PreviewDropdown, PreviewToolbar } from "ui-preview-kit";
import { useState } from "react";
import { BrandMark } from "@/components/brand-mark";

const screens = [
  { value: "overview", label: "Overview" },
  { value: "jobs", label: "Jobs" },
  { value: "detail", label: "Job detail" },
  { value: "workers", label: "Workers" },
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

export function PreviewClient() {
  const [screen, setScreen] = useState("overview");
  const fixture = fixtures[screen as keyof typeof fixtures];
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
      <div className="preview-frame">
        <div className="preview-dashboard">
          <div className="preview-topbar">
            <strong className="preview-brand">
              <BrandMark className="preview-brand-mark" />
              Jobatarium
            </strong>
            <span className="muted">Orchard Studio · Preview</span>
          </div>
          <div className="preview-content">
            <PageHeader
              eyebrow={fixture.eyebrow}
              title={fixture.title}
              description={fixture.description}
            />
            <div className="preview-metrics">
              {fixture.metrics.map(([label, value]) => (
                <div key={label} className="preview-metric">
                  <small>{label}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <Card className="panel-card">
              <div className="panel-heading">
                <div>
                  <h2>{screen === "detail" ? "Recent events" : "Recent jobs"}</h2>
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
          </div>
        </div>
      </div>
    </div>
  );
}
