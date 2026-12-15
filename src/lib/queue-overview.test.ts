import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getQueueOverview } from "./queue-overview";

describe("getQueueOverview", () => {
  const query = vi.fn();
  const pool = { query } as unknown as Pool;

  beforeEach(() => query.mockReset());

  it("returns the last run average and live jobs", async () => {
    const activeJob = {
      id: "job-1",
      handler: "demo.echo",
      state: "running",
      progress: { phase: "running", logs: [] },
      createdAt: "2026-12-14T10:00:00Z",
      updatedAt: "2026-12-14T10:00:02Z",
      startedAt: "2026-12-14T10:00:01Z",
      currentAttemptStartedAt: "2026-12-14T10:00:01Z",
      workerName: "local-worker",
    };
    query
      .mockResolvedValueOnce({
        rows: [
          {
            queueRunId: "run-1",
            queueRunStartedAt: "2026-12-14T10:00:00Z",
            averageExecutionMs: 12500,
            completedJobs: 2,
            queuedJobs: 1,
            runningJobs: 1,
            succeededJobs: 8,
            failedJobs: 3,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [activeJob] });

    await expect(getQueueOverview(pool, "organization")).resolves.toEqual({
      queueRunId: "run-1",
      queueRunStartedAt: "2026-12-14T10:00:00Z",
      averageExecutionMs: 12500,
      completedJobs: 2,
      queuedJobs: 1,
      runningJobs: 1,
      succeededJobs: 8,
      failedJobs: 3,
      jobs: [activeJob],
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[0]).toContain("latest_run AS");
    expect(query.mock.calls[0]?.[0]).toContain("total_execution_ms::float8 / completed_job_count");
    expect(query.mock.calls[0]?.[0]).toContain("ORDER BY started_at DESC, id DESC");
    expect(query.mock.calls[1]?.[0]).toContain("LIMIT 20");
    expect(query.mock.calls[0]?.[0]).toContain("state = 'succeeded'");
    expect(query.mock.calls[0]?.[0]).toContain("state = 'failed'");
  });

  it("handles an empty organization and a run with no completed executions", async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          {
            queueRunId: null,
            queueRunStartedAt: null,
            averageExecutionMs: null,
            completedJobs: 0,
            queuedJobs: 0,
            runningJobs: 0,
            succeededJobs: 0,
            failedJobs: 0,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(getQueueOverview(pool, "organization")).resolves.toMatchObject({
      queueRunId: null,
      averageExecutionMs: null,
      completedJobs: 0,
      queuedJobs: 0,
      runningJobs: 0,
      jobs: [],
      succeededJobs: 0,
      failedJobs: 0,
    });
  });

  it("defaults defensively if the database returns no summary row", async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });

    await expect(getQueueOverview(pool, "organization")).resolves.toEqual({
      queueRunId: null,
      queueRunStartedAt: null,
      averageExecutionMs: null,
      completedJobs: 0,
      queuedJobs: 0,
      runningJobs: 0,
      jobs: [],
      succeededJobs: 0,
      failedJobs: 0,
    });
  });
});
