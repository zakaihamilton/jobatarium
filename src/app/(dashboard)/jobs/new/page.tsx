import Link from "next/link";
import { Card, PageHeader } from "panel-frame-ui";
import { JobCreateForm } from "@/components/jobs/job-create-form";
import { getPool } from "@/db";
import { requireDashboardContext } from "@/lib/dashboard-context";

export const metadata = { title: "Submit job" };

export default async function NewJobPage() {
  const { organization } = await requireDashboardContext("jobatarium:jobs:submit");
  const result = await (await getPool()).query(
    `SELECT id, name, status, capabilities FROM workers WHERE organization_id = $1 ORDER BY name`,
    [organization.organizationId],
  );
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <PageHeader
          eyebrow="New job"
          title="Submit work"
          description="Choose a registered handler and send it to a compatible local worker."
        />
        <Link className="subtle-link" href="/jobs">
          ← Back to jobs
        </Link>
      </div>
      <div className="detail-grid">
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>Job request</h2>
              <p>Inputs are stored privately and attached to this job.</p>
            </div>
          </div>
          <div className="panel-body">
            <JobCreateForm organizationId={organization.organizationId} workers={result.rows} />
          </div>
        </Card>
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>How it works</h2>
              <p>Keep execution on your machine.</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="callout">
              <strong>Handlers are allowlisted locally.</strong>
              <br />
              Job payloads select a handler by name. Worker configuration defines what that handler
              can do; job data never supplies shell commands or remote endpoints.
            </div>
            <div className="callout" style={{ marginTop: 12 }}>
              <strong>Retries are durable.</strong>
              <br />
              Workers claim a short lease. If a worker goes away, the queue retries with backoff and
              marks exhausted runs failed.
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
