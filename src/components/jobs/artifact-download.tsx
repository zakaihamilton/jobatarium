"use client";

import { Button } from "panel-frame-ui";
import { useState } from "react";

export function ArtifactDownload({
  artifactId,
  organizationId,
  fileName,
}: {
  artifactId: string;
  organizationId: string;
  fileName: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/artifacts/${artifactId}/download?organizationId=${encodeURIComponent(organizationId)}`,
      );
      const data: unknown = await response.json().catch(() => null);
      if (
        !response.ok ||
        typeof data !== "object" ||
        data === null ||
        typeof (data as Record<string, unknown>).url !== "string"
      )
        throw new Error("Could not prepare artifact download.");
      const anchor = document.createElement("a");
      anchor.href = String((data as Record<string, unknown>).url);
      anchor.download = fileName;
      anchor.rel = "noopener";
      anchor.click();
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Download failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="artifact-download">
      <Button type="button" variant="quiet" disabled={busy} onClick={download}>
        {busy ? "Preparing…" : "Download"}
      </Button>
      {error ? <small className="form-error">{error}</small> : null}
    </span>
  );
}
