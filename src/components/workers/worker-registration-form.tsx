"use client";

import { Button } from "panel-frame-ui";
import { type FormEvent, useState } from "react";
import { responseError } from "@/lib/client-api";

type PairingWorker = { id: string; name: string };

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

function saveTemplate(value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2), "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "jobatarium.worker.template.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WorkerRegistrationForm({
  organizationId,
  rotateWorker,
}: {
  organizationId: string;
  rotateWorker?: PairingWorker | null;
}) {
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
  const rotating = Boolean(rotateWorker);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setPairing(null);
    setBusy(true);
    try {
      const configured = parseHandlerConfig(handlerConfigText);
      if (rotateWorker) {
        const response = await fetch(`/api/workers/${rotateWorker.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ organizationId, action: "rotate" }),
        });
        const data: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(responseError(data, "Could not rotate worker key."));
        const result = data as { pairingCode: string };
        const template = workerConfigTemplate(organizationId, configured.handlers);
        setPairing({ code: result.pairingCode, template });
        setMessage("A replacement key is ready. Pair and restart the worker within five minutes.");
      } else {
        const response = await fetch("/api/workers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ organizationId, name, capabilities: configured.capabilities }),
        });
        const data: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(responseError(data, "Could not register worker."));
        const result = data as { pairingCode: string };
        const template = workerConfigTemplate(organizationId, configured.handlers);
        setPairing({ code: result.pairingCode, template });
        setName("");
        setMessage("Worker created. Pair the local worker within five minutes.");
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : rotating
            ? "Could not rotate worker key."
            : "Could not register worker.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="worker-registration">
      <form className="form-stack" onSubmit={submit}>
        {rotateWorker ? (
          <p className="form-hint">
            Rotating <strong>{rotateWorker.name}</strong>. Its previous key will stop working after
            the replacement is issued.
          </p>
        ) : (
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
        )}
        <label className="form-field">
          <span>Local handler configuration (JSON)</span>
          <textarea
            value={handlerConfigText}
            onChange={(event) => setHandlerConfigText(event.target.value)}
            spellCheck={false}
            required
          />
          <small className="form-hint">
            Handler names become this worker’s claim allowlist. Local MCP commands and tool
            allowlists stay on the worker machine.
            {rotateWorker ? " Use this worker’s current local handler settings." : ""}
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
            {busy
              ? rotating
                ? "Rotating…"
                : "Creating…"
              : rotating
                ? "Rotate key"
                : "Register worker"}
          </Button>
        </div>
      </form>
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
              onClick={() => saveTemplate(pairing.template)}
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
    </div>
  );
}
