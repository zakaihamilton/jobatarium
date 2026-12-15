"use client";

import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Tooltip } from "panel-frame-ui";
import type { ReactNode } from "react";
import { useState } from "react";
import { responseError } from "@/lib/client-api";

type JobState = "queued" | "running" | "succeeded" | "failed" | "cancelled";

type Action = "retry" | "stop" | "restart" | "delete";

function errorMessage(data: unknown) {
  return responseError(data, "Could not update this job.");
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
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  async function runAction(action: Action) {
    setError("");
    setBusy(action);
    try {
      const response = await fetch(
        action === "delete" ? `/api/jobs/${jobId}` : `/api/jobs/${jobId}/${action}`,
        { method: action === "delete" ? "DELETE" : "POST" },
      );
      if (!response.ok) {
        setError(errorMessage(await response.json().catch(() => null)));
        return;
      }
      if (action === "delete") {
        router.push("/jobs");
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
          onClick={() => setStopDialogOpen(true)}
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

  if (state === "succeeded" || state === "failed" || state === "cancelled") {
    controls.push(
      <Tooltip
        key="delete"
        content="Permanently remove this job, its attempt history, logs, and artifact records."
        label="Delete job"
        placement="bottom"
      >
        <Button
          variant="secondary"
          type="button"
          onClick={() => setDeleteDialogOpen(true)}
          disabled={busy !== null}
        >
          {busy === "delete" ? "Deleting…" : "Delete job"}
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
      <ConfirmDialog
        open={stopDialogOpen}
        onOpenChange={setStopDialogOpen}
        title={state === "queued" ? "Cancel queued job?" : "Stop running job?"}
        description={
          state === "queued"
            ? "This will cancel the job before a worker starts it."
            : "This asks the current worker to stop its attempt. The worker may need a moment to respond."
        }
        confirmLabel={state === "queued" ? "Cancel job" : "Stop job"}
        cancelLabel="Keep job"
        confirmDisabled={busy !== null}
        cancelDisabled={busy !== null}
        onConfirm={() => {
          setStopDialogOpen(false);
          void runAction("stop");
        }}
      />
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Delete this job permanently?"
        description="This removes the job, all attempt history and logs, and its artifact records. Uploaded artifact files will be queued for cleanup. This cannot be undone."
        confirmLabel="Delete job"
        cancelLabel="Keep job"
        confirmVariant="danger"
        confirmDisabled={busy !== null}
        cancelDisabled={busy !== null}
        onConfirm={() => {
          setDeleteDialogOpen(false);
          void runAction("delete");
        }}
      />
    </div>
  );
}
