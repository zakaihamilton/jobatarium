"use client";

import { Button } from "panel-frame-ui";
import { type FormEvent, useState } from "react";

type Worker = {
  id: string;
  name: string;
  status: string;
  capabilities: string[];
  lastSeenAt: string | null;
};

function workerConfig(organizationId: string, token: string, handlers: unknown[]) {
  return {
    apiUrl: typeof window === "undefined" ? "http://localhost:3000" : window.location.origin,
    organizationId,
    token,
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

function saveConfig(value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2), "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "jobatarium.worker.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WorkerManager({
  organizationId,
  initialWorkers,
}: {
  organizationId: string;
  initialWorkers: Worker[];
}) {
  const [workers, setWorkers] = useState(initialWorkers);
  const [name, setName] = useState("");
  const [handlerConfigText, setHandlerConfigText] = useState(
    '[\n  { "kind": "demo.echo", "handler": "demo.echo" }\n]',
  );
  const [token, setToken] = useState("");
  const [config, setConfig] = useState<ReturnType<typeof workerConfig> | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setToken("");
    setConfig(null);
    setBusy(true);
    try {
      const configured = parseHandlerConfig(handlerConfigText);
      const response = await fetch("/api/workers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, name, capabilities: configured.capabilities }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          typeof data === "object" &&
            data !== null &&
            typeof (data as Record<string, unknown>).error === "string"
            ? String((data as Record<string, unknown>).error)
            : "Could not register worker.",
        );
      const result = data as { worker: Worker; token: string };
      const saved = workerConfig(organizationId, result.token, configured.handlers);
      setWorkers((items) => [result.worker, ...items]);
      setToken(result.token);
      setConfig(saved);
      setName("");
      setMessage("Worker created. Save its API key in the local worker config now.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not register worker.");
    } finally {
      setBusy(false);
    }
  }

  async function manage(workerId: string, action: "rotate" | "disable") {
    setError("");
    setMessage("");
    setToken("");
    setConfig(null);
    setBusy(true);
    try {
      const configured = action === "rotate" ? parseHandlerConfig(handlerConfigText) : null;
      const response =
        action === "rotate"
          ? await fetch(`/api/workers/${workerId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ organizationId, action: "rotate" }),
            })
          : await fetch(
              `/api/workers/${workerId}?organizationId=${encodeURIComponent(organizationId)}`,
              { method: "DELETE" },
            );
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          typeof data === "object" &&
            data !== null &&
            typeof (data as Record<string, unknown>).error === "string"
            ? String((data as Record<string, unknown>).error)
            : "Worker action failed.",
        );
      if (action === "rotate") {
        const result = data as { token: string };
        const saved = workerConfig(organizationId, result.token, configured?.handlers ?? []);
        setToken(result.token);
        setConfig(saved);
        setMessage("A replacement key is ready. Update the worker config and restart that worker.");
      } else {
        setWorkers((items) =>
          items.map((item) => (item.id === workerId ? { ...item, status: "disabled" } : item)),
        );
        setMessage("Worker disabled. Its Perminister integration key has been revoked.");
      }
    } catch (manageError) {
      setError(manageError instanceof Error ? manageError.message : "Worker action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="worker-manager">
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
            Handler names become this worker’s claim allowlist. The config is delivered only to your
            browser; local MCP commands and tool allowlists stay on your machine.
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
      {token && config ? (
        <div className="worker-key-box">
          <strong>Worker key · copy it now</strong>
          <code className="mono">{token}</code>
          <p className="form-hint">
            This is shown once. Keep the downloaded file private; it contains the worker credential.
          </p>
          <div className="inline-actions">
            <Button type="button" variant="secondary" onClick={() => saveConfig(config)}>
              Download worker config
            </Button>
            <Button
              type="button"
              variant="quiet"
              onClick={() => navigator.clipboard.writeText(token)}
            >
              Copy key
            </Button>
          </div>
          <pre className="json-block">{JSON.stringify(config, null, 2)}</pre>
          <p className="form-hint">
            The downloaded config already includes these handlers. Keep it private; it contains a
            one-time Perminister API key.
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
              <div className="inline-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || worker.status !== "active"}
                  onClick={() => manage(worker.id, "rotate")}
                >
                  Rotate key
                </Button>
                <Button
                  type="button"
                  variant="quiet"
                  disabled={busy || worker.status !== "active"}
                  onClick={() => manage(worker.id, "disable")}
                >
                  Disable
                </Button>
              </div>
            </article>
          ))
        ) : (
          <div className="empty-note">No workers registered yet.</div>
        )}
      </div>
    </div>
  );
}
