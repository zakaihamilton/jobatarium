"use client";

import { useRouter } from "next/navigation";
import { Button, Tooltip } from "panel-frame-ui";
import type { ReactNode } from "react";
import { useState } from "react";

type JobState = "queued" | "running" | "succeeded" | "failed" | "cancelled";

type Action = "retry" | "stop" | "restart";

function errorMessage(data: unknown) {
  return typeof data === "object" &&
    data !== null &&
    typeof (data as Record<string, unknown>).error === "string"
    ? String((data as Record<string, unknown>).error)
    : "Could not update this job.";
}

export function JobActions({
  jobId,
  state,
  cancelRequested,
}: {
  jobId: string;
  state: JobState;
  cancelRequested: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);

  async function runAction(action: Action) {
    setError("");
    setBusy(action);
    try {
      const response = await fetch(`/api/jobs/${jobId}/${action}`, { method: "POST" });
      if (!response.ok) {
        setError(errorMessage(await response.json().catch(() => null)));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach Jobatarium. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const controls: ReactNode[] = [];
  if (state === "failed") {
    controls.push(
      <Tooltip
        key="retry"
        content="Queue another attempt for this failed job. Earlier attempt logs stay available."
        label="Retry job"
        placement="bottom"
      >
        <Button
          variant="secondary"
          type="button"
          onClick={() => runAction("retry")}
          disabled={busy !== null}
        >
          {busy === "retry" ? "Retrying…" : "Retry job"}
        </Button>
      </Tooltip>,
    );
  }
  if (state === "queued" || state === "running") {
    controls.push(
      <Tooltip
        key="stop"
        content="Cancel a queued job or ask its worker to stop the active attempt."
        label="Stop job"
        placement="bottom"
        wrapperClassName="job-action-tooltip job-action-stop"
      >
        <Button
          variant="secondary"
          type="button"
          onClick={() => runAction("stop")}
          disabled={busy !== null || cancelRequested}
        >
          {busy === "stop" ? "Stopping…" : cancelRequested ? "Stop requested" : "Stop job"}
        </Button>
      </Tooltip>,
    );
  }
  if (state === "succeeded" || state === "cancelled") {
    controls.push(
      <Tooltip
        key="restart"
        content="Start a fresh run while keeping this job’s previous attempt history and logs."
        label="Restart job"
        placement="bottom"
      >
        <Button
          variant="secondary"
          type="button"
          onClick={() => runAction("restart")}
          disabled={busy !== null}
        >
          {busy === "restart" ? "Restarting…" : "Restart job"}
        </Button>
      </Tooltip>,
    );
  }

  return (
    <div className="job-control-wrap">
      <div className="job-control-buttons">{controls}</div>
      {cancelRequested && state === "running" ? (
        <span className="stop-requested-note" role="status">
          Stop requested
        </span>
      ) : null}
      {error ? (
        <small className="job-control-error" role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}
