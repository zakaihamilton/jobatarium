import { notFound } from "next/navigation";
import { PreviewClient } from "@/components/dashboard/preview-client";

export const metadata = { title: "UI preview" };

export default async function UiPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ screen?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { screen } = await searchParams;
  const initialScreen =
    typeof screen === "string" && ["overview", "jobs", "detail", "workers"].includes(screen)
      ? screen
      : "overview";
  return <PreviewClient initialScreen={initialScreen} />;
}
