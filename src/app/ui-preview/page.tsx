import { notFound } from "next/navigation";
import { PreviewClient } from "@/components/dashboard/preview-client";

export const metadata = { title: "UI preview" };

export default function UiPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PreviewClient />;
}
