import { Card, PageHeader } from "panel-frame-ui";
import { requireDashboardContext } from "@/lib/dashboard-context";

export const metadata = { title: "API guide" };

export default async function ApiGuidePage() {
  await requireDashboardContext();
  const curl = [
    'curl -X POST "$JOBATARIUM_URL/api/jobs" \\',
    '  -H "Authorization: Bearer $JOBATARIUM_API_KEY" \\',
    '  -H "Content-Type: application/json" \\',
    '  -H "Idempotency-Key: report-2026-11-28" \\',
    "  -d '{",
    '    "organizationId": "<organization-uuid>",',
    '    "handler": "demo.echo",',
    '    "payload": { "message": "hello" }',
    "  }'",
  ].join("\n");
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Developer"
        title="API guide"
        description="Push organization-scoped jobs into the durable queue."
      />
      <Card className="panel-card">
        <div className="panel-heading">
          <div>
            <h2>Submit a job</h2>
            <p>
              Use a Perminister service key with the jobs:submit action or an authenticated app
              session.
            </p>
          </div>
        </div>
        <div className="panel-body">
          <pre className="json-block">{curl}</pre>
        </div>
      </Card>
      <div className="detail-grid">
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>Queue and worker routes</h2>
              <p>All endpoints enforce Perminister actions and organization scope.</p>
            </div>
          </div>
          <div className="panel-body">
            <dl className="api-route-list">
              <dt>
                <code>GET /api/jobs</code>
              </dt>
              <dd>
                List jobs. Optional <code>state</code>, <code>limit</code>, and <code>cursor</code>.
              </dd>
              <dt>
                <code>GET /api/jobs/:jobId</code>
              </dt>
              <dd>Fetch a job, attempts, events, and artifacts.</dd>
              <dt>
                <code>POST /api/jobs/:jobId/retry</code>
              </dt>
              <dd>Retry a failed job you submitted; admins can retry any failed job.</dd>
              <dt>
                <code>POST /api/jobs/:jobId/stop</code>
              </dt>
              <dd>Stop a queued job or request cancellation of a running job.</dd>
              <dt>
                <code>POST /api/jobs/:jobId/restart</code>
              </dt>
              <dd>Start a fresh run for a succeeded or cancelled job.</dd>
              <dt>
                <code>POST /api/worker/jobs/claim</code>
              </dt>
              <dd>Claim the next compatible job with a renewable lease.</dd>
              <dt>
                <code>POST /api/worker/jobs/:jobId/heartbeat</code>
              </dt>
              <dd>Renew lease and report progress.</dd>
              <dt>
                <code>POST /api/worker/jobs/:jobId/complete</code>
              </dt>
              <dd>Report result and attach uploaded output files.</dd>
              <dt>
                <code>POST /api/worker/jobs/:jobId/fail</code>
              </dt>
              <dd>Report failure and schedule a retry when attempts remain.</dd>
              <dt>
                <code>POST /api/worker/jobs/:jobId/cancel</code>
              </dt>
              <dd>Report that a worker stopped a job after a cancellation request.</dd>
            </dl>
          </div>
        </Card>
        <Card className="panel-card">
          <div className="panel-heading">
            <div>
              <h2>Artifact uploads</h2>
              <p>Direct-to-Spaces multipart upload</p>
            </div>
          </div>
          <div className="panel-body">
            <p className="body-copy">
              Start with <code>POST /api/artifacts</code>, request signed part URLs at{" "}
              <code>POST /api/artifacts/:id/parts</code>, upload each part to Spaces, then call{" "}
              <code>POST /api/artifacts/:id/complete</code>. Attach ready input artifact IDs when
              you submit the job.
            </p>
            <p className="body-copy">
              The bucket stays private. Browser upload uses 8 MiB parts, and each file is capped at
              1 GB.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
