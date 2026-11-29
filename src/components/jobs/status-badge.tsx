import { Badge } from "panel-frame-ui";

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "succeeded" || status === "active"
      ? "success"
      : status === "failed" || status === "disabled"
        ? "danger"
        : status === "running"
          ? "accent"
          : status === "queued"
            ? "warning"
            : "neutral";
  return <Badge tone={tone}>{status.replaceAll("_", " ")}</Badge>;
}
