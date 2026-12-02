"use client";

import { Button } from "panel-frame-ui";
import { type FormEvent, useState } from "react";

export function RetentionForm({
  organizationId,
  initialDays,
}: {
  organizationId: string;
  initialDays: number;
}) {
  const [days, setDays] = useState(String(initialDays));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, retentionDays: Number(days) }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          typeof data === "object" &&
            data !== null &&
            typeof (data as Record<string, unknown>).error === "string"
            ? String((data as Record<string, unknown>).error)
            : "Could not save retention.",
        );
      setMessage("Retention settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save retention.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={save}>
      <label className="form-field">
        <span>Keep completed jobs for (days)</span>
        <input
          type="number"
          min={7}
          max={3650}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          required
        />
        <small className="form-hint">
          After this period, terminal job records and attached artifacts are permanently deleted.
          Active and queued jobs are kept.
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
          {busy ? "Saving…" : "Save retention"}
        </Button>
      </div>
    </form>
  );
}
