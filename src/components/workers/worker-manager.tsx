"use client";

import { Button } from "panel-frame-ui";
import { type FormEvent, useState } from "react";
import { responseError } from "@/lib/client-api";

type Worker = {
  id: string;
  name: string;
  status: "active" | "paused" | "disabled";
  capabilities: string[];
  lastSeenAt: string | null;
};

function workerConfigTemplate(organizationId: string, handlers: unknown[]) {
  return {
    apiUrl: typeof window === "undefined" ? "http://localhost:3000" : window.location.origin,
    organizationId,
    pollIntervalMs: 5000,
    heartbeatSeconds: 20,
    leaseSeconds: 60,
    concurrency: 1,
    handlers,
  };
}

function parseHandlerConfig(value: string) {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.length < 1)
    throw new Error("Handler configuration must be a non-empty JSON array.");
  const capabilities = parsed.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const config = item as Record<string, unknown>;
    if (config.kind === "mcp" && Array.isArray(config.tools))
      return config.tools.flatMap((tool) =>
        typeof tool === "object" &&
        tool !== null &&
        typeof (tool as Record<string, unknown>).handler === "string"
          ? [(tool as Record<string, unknown>).handler as string]
          : [],
      );
    return typeof config.handler === "string" ? [config.handler] : [];
  });
  if (
    capabilities.length < 1 ||
    capabilities.some((item) => !/^[a-z][a-z0-9_.-]{1,127}$/.test(item))
  ) {
    throw new Error("Every handler needs a valid handler name.");
  }
  return { handlers: parsed, capabilities };
}

function saveConfig(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2), "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WorkerManager({
  organizationId,
  initialWorkers,
  canManageWorkers,
}: {
  organizationId: string;
  initialWorkers: Worker[];
  canManageWorkers: boolean;
}) {
  const [workers, setWorkers] = useState(initialWorkers);
  const [name, setName] = useState("");
  const [handlerConfigText, setHandlerConfigText] = useState(
    '[\n  { "kind": "demo.echo", "handler": "demo.echo" }\n]',
  );
  const [pairing, setPairing] = useState<{
    code: string;
    template: ReturnType<typeof workerConfigTemplate>;
  } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setPairing(null);
    setBusy(true);
    try {
      const configured = parseHandlerConfig(handlerConfigText);
      const response = await fetch("/api/workers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, name, capabilities: configured.capabilities }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseError(data, "Could not register worker."));
      const result = data as { worker: Worker; pairingCode: string };
      const template = workerConfigTemplate(organizationId, configured.handlers);
      setWorkers((items) => [result.worker, ...items]);
      setPairing({ code: result.pairingCode, template });
      setName("");
      setMessage("Worker created. Pair the local worker within five minutes.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not register worker.");
    } finally {
      setBusy(false);
    }
  }

  async function manage(workerId: string, action: "rotate" | "disable" | "pause" | "resume") {
    setError("");
    setMessage("");
    setPairing(null);
    setBusy(true);
    try {
      const configured = action === "rotate" ? parseHandlerConfig(handlerConfigText) : null;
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
      if (action === "rotate") {
        const result = data as { pairingCode: string };
        const template = workerConfigTemplate(organizationId, configured?.handlers ?? []);
        setPairing({ code: result.pairingCode, template });
        setMessage("A replacement key is ready. Pair and restart the worker within five minutes.");
      } else if (action === "disable") {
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
      {canManageWorkers ? (
        <form className="form-stack" onSubmit={submit}>
          <label className="form-field">
            <span>Worker name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
              placeholder="studio-mac-mini"
            />
          </label>
          <label className="form-field">
            <span>Local handler configuration (JSON)</span>
            <textarea
              value={handlerConfigText}
              onChange={(event) => setHandlerConfigText(event.target.value)}
              spellCheck={false}
              required
            />
            <small className="form-hint">
              Handler names become this worker’s claim allowlist. The config is delivered only to
              your browser; local MCP commands and tool allowlists stay on your machine.
            </small>
          </label>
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
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Register worker"}
            </Button>
          </div>
        </form>
      ) : null}
      <p className="form-hint worker-control-hint">
        Pause stops new claims while existing jobs finish. The worker resumes without a restart;
        disable revokes its access.
      </p>
      {pairing ? (
        <div className="worker-key-box" role="status" aria-label="Worker pairing details">
          <strong>One-time worker pairing code</strong>
          <code className="mono">{pairing.code}</code>
          <p className="form-hint">
            Expires in five minutes and works once. The API key goes directly from Jobatarium to the
            local CLI; it is never sent to this browser.
          </p>
          <div className="inline-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => saveConfig(pairing.template, "jobatarium.worker.template.json")}
            >
              Download handler template
            </Button>
            <Button
              type="button"
              variant="quiet"
              onClick={() => navigator.clipboard.writeText(pairing.code)}
            >
              Copy pairing code
            </Button>
          </div>
          <p className="form-hint">
            On the worker machine, run <code>pnpm worker pair {pairing.code}</code> after saving the
            template as <code>jobatarium.worker.template.json</code>. Then start it with{" "}
            <code>pnpm worker</code>. Keep the template private if it contains local tool settings.
          </p>
        </div>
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
