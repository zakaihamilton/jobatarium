import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader } from "panel-frame-ui";
import { ArtifactDownload } from "@/components/jobs/artifact-download";
import { RetryButton } from "@/components/jobs/retry-button";
import { StatusBadge } from "@/components/jobs/status-badge";
import { getPool } from "@/db";
import { getJobDetail } from "@/lib/jobs";
import { requireDashboardContext } from "@/lib/dashboard-context";

export const metadata = { title: "Job details" };

export default async function JobDetailPage({ params }: { params: Promise<{ jobId: string }> }) {
  const [{ organization }, { jobId }] = await Promise.all([requireDashboardContext(), params]);
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const job = await getJobDetail(await getPool(), organization.organizationId, jobId);
  if (!job) notFound();
  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div>
          <div className="breadcrumb">
            <Link href="/jobs">Jobs</Link>
            <span aria-hidden="true">/</span>
            <span>Job detail</span>
          </div>
          <PageHeader
            eyebrow={job.handler}
            title={<span className="mono detail-job-id">{job.id}</span>}
            description={`Submitted ${new Date(job.createdAt).toLocaleString()}`}
          />
        </div>
        <div className="page-actions">
          <StatusBadge status={job.state} />
          {job.state === "failed" ? <RetryButton jobId={job.id} /> : null}
        </div>
      </div>
      <div className="detail-grid">
        <div className="page-stack">
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Request payload</h2>
                <p>Sent to the worker’s configured handler</p>
              </div>
            </div>
            <div className="panel-body">
              <pre className="json-block">{JSON.stringify(job.payload, null, 2)}</pre>
            </div>
          </Card>
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Result</h2>
                <p>
                  {job.errorMessage
                    ? "The latest attempt reported an error."
                    : "Returned by the local handler."}
                </p>
              </div>
            </div>
            <div className="panel-body">
              {job.result ? (
                <pre className="json-block">{JSON.stringify(job.result, null, 2)}</pre>
              ) : job.errorMessage ? (
                <div className="result-banner error">{job.errorMessage}</div>
              ) : (
                <div className="empty-note">No result yet.</div>
              )}
            </div>
          </Card>
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Artifacts</h2>
                <p>Private input and output files</p>
              </div>
              <Badge>{job.artifacts.length}</Badge>
            </div>
            {job.artifacts.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Direction</th>
                      <th>Size</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {job.artifacts.map((artifact) => (
                      <tr key={artifact.id}>
                        <td>{artifact.fileName}</td>
                        <td>{artifact.direction}</td>
                        <td>{(Number(artifact.sizeBytes) / (1024 * 1024)).toFixed(1)} MB</td>
                        <td>{artifact.state}</td>
                        <td>
                          {artifact.state === "ready" ? (
                            <ArtifactDownload
                              artifactId={artifact.id}
                              organizationId={organization.organizationId}
                              fileName={artifact.fileName}
                            />
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-note">No files are attached.</div>
            )}
          </Card>
        </div>
        <div className="page-stack">
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Run details</h2>
                <p>Current queue state</p>
              </div>
            </div>
            <div className="panel-body">
              <dl className="detail-list">
                <dt>Status</dt>
                <dd>
                  <StatusBadge status={job.state} />
                </dd>
                <dt>Attempts</dt>
                <dd>
                  {job.attemptCount} of {job.maxAttempts}
                </dd>
                <dt>Created</dt>
                <dd>{new Date(job.createdAt).toLocaleString()}</dd>
                <dt>Started</dt>
                <dd>{job.startedAt ? new Date(job.startedAt).toLocaleString() : "—"}</dd>
                <dt>Finished</dt>
                <dd>{job.finishedAt ? new Date(job.finishedAt).toLocaleString() : "—"}</dd>
                <dt>Target worker</dt>
                <dd className="mono">{job.targetWorkerId ?? "Any compatible worker"}</dd>
              </dl>
            </div>
          </Card>
          <Card className="panel-card">
            <div className="panel-heading">
              <div>
                <h2>Timeline</h2>
                <p>Queue and worker events</p>
              </div>
            </div>
            <div className="panel-body">
              <div className="event-list">
                {job.events.map((event) => (
                  <div key={event.id} className="event-item">
                    <span className="event-dot" />
                    <div>
                      <strong>{event.message ?? event.eventType}</strong>
                      <small>
                        {event.eventType} · {new Date(event.createdAt).toLocaleString()}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
