"use client";

import { useRouter } from "next/navigation";
import { Button } from "panel-frame-ui";
import { useState } from "react";
import { responseError } from "@/lib/client-api";

type Worker = {
  id: string;
  name: string;
  status: "active" | "paused" | "disabled";
  capabilities: string[];
  lastSeenAt: string | null;
};

export function WorkerManager({
  organizationId,
  initialWorkers,
  canManageWorkers,
}: {
  organizationId: string;
  initialWorkers: Worker[];
  canManageWorkers: boolean;
}) {
  const router = useRouter();
  const [workers, setWorkers] = useState(initialWorkers);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function manage(workerId: string, action: "rotate" | "disable" | "pause" | "resume") {
    setError("");
    setMessage("");
    if (action === "rotate") {
      router.push(`/workers/new?rotate=${encodeURIComponent(workerId)}`);
      return;
    }
    setBusy(true);
    try {
      const response =
        action === "disable"
          ? await fetch(
              `/api/workers/${workerId}?organizationId=${encodeURIComponent(organizationId)}`,
              { method: "DELETE" },
            )
          : await fetch(`/api/workers/${workerId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ organizationId, action }),
            });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseError(data, "Worker action failed."));
      if (action === "disable") {
        setWorkers((items) =>
          items.map((item) => (item.id === workerId ? { ...item, status: "disabled" } : item)),
        );
        setMessage("Worker disabled. Its Perminister integration key has been revoked.");
      } else {
        const result = data as { worker: Worker };
        setWorkers((items) => items.map((item) => (item.id === workerId ? result.worker : item)));
        setMessage(
          action === "pause"
            ? "Worker paused. New jobs will wait; jobs already running can finish."
            : "Worker resumed. It can claim compatible queued jobs again.",
        );
      }
    } catch (manageError) {
      setError(manageError instanceof Error ? manageError.message : "Worker action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="worker-manager">
      <p className="form-hint worker-control-hint">
        Pause stops new claims while existing jobs finish. The worker resumes without a restart;
        disable revokes its access.
      </p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="form-hint" role="status">
          {message}
        </p>
      ) : null}
      <div className="worker-card-list">
        {workers.length ? (
          workers.map((worker) => (
            <article key={worker.id} className="worker-row">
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
                <small className="muted">
                  Last seen{" "}
                  {worker.lastSeenAt ? new Date(worker.lastSeenAt).toLocaleString() : "not yet"}
                </small>
              </div>
              {canManageWorkers && worker.status !== "disabled" ? (
                <div className="inline-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      manage(worker.id, worker.status === "active" ? "pause" : "resume")
                    }
                  >
                    {worker.status === "active" ? "Pause" : "Resume"}
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => manage(worker.id, "rotate")}
                  >
                    Rotate key
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => manage(worker.id, "disable")}
                  >
                    Disable
                  </Button>
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <div className="empty-note">No workers registered yet.</div>
        )}
      </div>
    </div>
  );
}
