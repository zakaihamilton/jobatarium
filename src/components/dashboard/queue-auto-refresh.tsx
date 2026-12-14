"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const ACTIVE_REFRESH_INTERVAL_MS = 5_000;
const IDLE_REFRESH_INTERVAL_MS = 15_000;

export function QueueAutoRefresh({ hasActiveJobs }: { hasActiveJobs: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };

    const interval = window.setInterval(
      refreshWhenVisible,
      hasActiveJobs ? ACTIVE_REFRESH_INTERVAL_MS : IDLE_REFRESH_INTERVAL_MS,
    );
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [hasActiveJobs, router]);

  return null;
}
