"use client";

import { Button } from "panel-frame-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RetryButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function retry() {
    setError("");
    setBusy(true);
    const response = await fetch(`/api/jobs/${jobId}/retry`, { method: "POST" });
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);
      setError(
        typeof data === "object" &&
          data !== null &&
          typeof (data as Record<string, unknown>).error === "string"
          ? String((data as Record<string, unknown>).error)
          : "Could not retry job.",
      );
    } else router.refresh();
    setBusy(false);
  }
  return (
    <div className="inline-actions">
      <Button variant="secondary" type="button" onClick={retry} disabled={busy}>
        {busy ? "Retrying…" : "Retry job"}
      </Button>
      {error ? <small className="form-error">{error}</small> : null}
    </div>
  );
}
