"use client";

import { useRouter } from "next/navigation";
import { Button } from "panel-frame-ui";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { MAX_ARTIFACT_BYTES, MULTIPART_PART_BYTES } from "@/lib/artifact-limits";

type WorkerOption = { id: string; name: string; capabilities: string[]; status: string };

async function jsonRequest(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      typeof data === "object" &&
        data !== null &&
        typeof (data as Record<string, unknown>).error === "string"
        ? String((data as Record<string, unknown>).error)
        : "The request failed.",
    );
  return data as Record<string, unknown>;
}

async function uploadFile(file: File, organizationId: string, onProgress: (value: number) => void) {
  if (file.size < 1 || file.size > MAX_ARTIFACT_BYTES)
    throw new Error(`${file.name} must be smaller than 1 GB.`);
  const initialized = await jsonRequest("/api/artifacts", {
    organizationId,
    direction: "input",
    fileName: file.name,
    contentType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  });
  const artifact = initialized.artifact as { id: string };
  const partResponse = await fetch(`/api/artifacts/${artifact.id}/parts`, { method: "POST" });
  const partData: unknown = await partResponse.json().catch(() => null);
  if (!partResponse.ok || typeof partData !== "object" || partData === null)
    throw new Error("Could not prepare upload parts.");
  const parts = (partData as { parts: Array<{ partNumber: number; url: string }> }).parts;
  let completeBytes = 0;
  let nextPart = 0;
  const upload = async () => {
    while (nextPart < parts.length) {
      const index = nextPart++;
      const part = parts[index];
      const start = (part.partNumber - 1) * MULTIPART_PART_BYTES;
      const chunk = file.slice(start, Math.min(start + MULTIPART_PART_BYTES, file.size));
      const response = await fetch(part.url, { method: "PUT", body: chunk });
      if (!response.ok)
        throw new Error(`Upload of ${file.name} failed on part ${part.partNumber}.`);
      completeBytes += chunk.size;
      onProgress(Math.round((completeBytes / file.size) * 100));
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, parts.length) }, upload));
  const completed = await fetch(`/api/artifacts/${artifact.id}/complete`, { method: "POST" });
  if (!completed.ok) {
    const result = await completed.json().catch(() => null);
    throw new Error(
      typeof result === "object" && result !== null && typeof result.error === "string"
        ? result.error
        : "Could not finish upload.",
    );
  }
  return artifact.id;
}

export function JobCreateForm({
  organizationId,
  workers,
}: {
  organizationId: string;
  workers: WorkerOption[];
}) {
  const router = useRouter();
  const [handler, setHandler] = useState("demo.echo");
  const [payloadText, setPayloadText] = useState('{\n  "message": "Hello from Jobatarium"\n}');
  const [targetWorkerId, setTargetWorkerId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    setFiles(Array.from(event.target.files ?? []));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = JSON.parse(payloadText) as unknown;
      if (typeof payload !== "object" || payload === null || Array.isArray(payload))
        throw new Error("Payload must be a JSON object.");
      const artifactIds: string[] = [];
      for (const file of files) {
        const id = await uploadFile(file, organizationId, (value) =>
          setProgress((current) => ({ ...current, [file.name]: value })),
        );
        artifactIds.push(id);
      }
      const result = await jsonRequest("/api/jobs", {
        organizationId,
        handler,
        payload,
        ...(targetWorkerId ? { targetWorkerId } : {}),
        artifactIds,
      });
      const job = result.job as { id: string };
      router.push(`/jobs/${job.id}`);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not create job.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label className="form-field">
        <span>Handler</span>
        <select value={handler} onChange={(event) => setHandler(event.target.value)}>
          <option value="demo.echo">demo.echo · built-in example</option>
          <option value="ollama.generate">ollama.generate · local model</option>
          {workers
            .flatMap((worker) => worker.capabilities)
            .filter((item) => item.startsWith("mcp."))
            .filter((item, i, all) => all.indexOf(item) === i)
            .map((item) => (
              <option key={item} value={item}>
                {item} · MCP tool
              </option>
            ))}
        </select>
      </label>
      <label className="form-field">
        <span>Payload (JSON)</span>
        <textarea
          value={payloadText}
          onChange={(event) => setPayloadText(event.target.value)}
          spellCheck={false}
          required
        />
        <small className="form-hint">
          For Ollama, use a prompt field and an optional allowlisted model name. MCP jobs may
          include an arguments object.
        </small>
      </label>
      <label className="form-field">
        <span>Run on worker</span>
        <select value={targetWorkerId} onChange={(event) => setTargetWorkerId(event.target.value)}>
          <option value="">Any compatible worker</option>
          {workers
            .filter((worker) => worker.status === "active" && worker.capabilities.includes(handler))
            .map((worker) => (
              <option key={worker.id} value={worker.id}>
                {worker.name}
              </option>
            ))}
        </select>
      </label>
      <label className="form-field">
        <span>Input files</span>
        <input type="file" multiple onChange={selectFiles} />
        <small className="form-hint">
          Up to 1 GB per file. Files upload directly to your private Spaces bucket in{" "}
          {Math.ceil(MULTIPART_PART_BYTES / (1024 * 1024))} MB parts.
        </small>
      </label>
      {files.length ? (
        <div className="file-list">
          {files.map((file) => (
            <div key={`${file.name}-${file.size}`}>
              <span>{file.name}</span>
              <small>{progress[file.name] ?? 0}%</small>
            </div>
          ))}
        </div>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={busy}>
          {busy ? "Submitting…" : "Submit job"}
        </Button>
      </div>
    </form>
  );
}
