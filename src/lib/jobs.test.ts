import type { Pool, PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ensureQueueRunForEnqueue,
  finishJob,
  listJobs,
  restartJob,
  retryJob,
  type JobSortField,
} from "./jobs";

const sortCases: Array<[JobSortField, string]> = [
  ["id", "id"],
  ["handler", "handler"],
  ["sourceKey", "payload #>> '{arguments,sourceKey}'"],
  ["state", "state"],
  ["attemptCount", "attempt_count"],
  ["createdAt", "created_at"],
  ["finishedAt", "finished_at"],
];

describe("listJobs sorting", () => {
  const query = vi.fn();
  const pool = { query } as unknown as Pool;

  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [] });
  });

  it.each(sortCases)("sorts %s ascending with a stable ID tie-breaker", async (sort, column) => {
    await listJobs(pool, "organization", { sort, direction: "asc", limit: 100 });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(`ORDER BY ${column} ASC NULLS LAST, id ASC LIMIT $2`),
      ["organization", 101],
    );
  });

  it("sorts descending and leaves null dates last", async () => {
    await listJobs(pool, "organization", {
      sort: "finishedAt",
      direction: "desc",
    });

    expect(query.mock.calls[0]?.[0]).toContain("ORDER BY finished_at DESC NULLS LAST, id DESC");
  });

  it("keeps the existing newest-first order when no sort is provided", async () => {
    await listJobs(pool, "organization", {});

    expect(query.mock.calls[0]?.[0]).toContain("ORDER BY created_at DESC, id DESC");
  });

  it("falls back safely for invalid runtime sort input", async () => {
    await listJobs(pool, "organization", {
      sort: "created_at; DROP TABLE jobs" as JobSortField,
      direction: "desc",
    });

    expect(query.mock.calls[0]?.[0]).toContain("ORDER BY created_at DESC, id DESC");
  });
});

describe("ensureQueueRunForEnqueue", () => {
  it("reuses the run of an already active queue", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "active-run" }] });
    const client = { query } as unknown as PoolClient;

    await expect(ensureQueueRunForEnqueue(client, "organization")).resolves.toBe("active-run");
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain("state IN ('queued', 'running')");
  });

  it("starts a fresh run after the queue is idle", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: "fresh-run" }] });
    const client = { query } as unknown as PoolClient;

    await expect(ensureQueueRunForEnqueue(client, "organization")).resolves.toBe("fresh-run");
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1]?.[0]).toContain("INSERT INTO queue_runs");
  });

  it("repairs active jobs without a run assignment before reusing the queue", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: null }] })
      .mockResolvedValueOnce({ rows: [{ id: "repaired-run" }] })
      .mockResolvedValueOnce({ rowCount: 2 });
    const client = { query } as unknown as PoolClient;

    await expect(ensureQueueRunForEnqueue(client, "organization")).resolves.toBe("repaired-run");
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[2]?.[0]).toContain("queue_run_id = $2");
  });
});

describe("queue run boundaries", () => {
  it.each([
    ["retryJob", retryJob, "failed"],
    ["restartJob", restartJob, "succeeded"],
  ] as const)("assigns %s to a fresh run when the queue is idle", async (_name, enqueue, state) => {
    const returnedJob = { id: "job-1", state };
    const query = vi.fn(async (statement: string, _values?: unknown[]) => {
      if (statement.includes("SELECT id FROM jobs")) return { rows: [{ id: "job-1" }] };
      if (statement.includes("SELECT queue_run_id AS id")) return { rows: [] };
      if (statement.includes("INSERT INTO queue_runs")) return { rows: [{ id: "fresh-run" }] };
      if (statement.includes("UPDATE jobs SET state = 'queued'")) return { rows: [returnedJob] };
      return { rows: [], rowCount: 1 };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    await enqueue(pool, "organization", "job-1");

    const update = query.mock.calls.find(([statement]) =>
      statement.includes("UPDATE jobs SET state = 'queued'"),
    );
    expect(update?.[0]).toContain("queue_run_id = $3");
    expect(update?.[1]).toEqual(["organization", "job-1", "fresh-run", 5]);
    expect(query).toHaveBeenCalledWith("COMMIT");
  });

  it("upserts a terminal job’s total attempt time once per queue run", async () => {
    const terminalJob = { id: "job-1", state: "succeeded" };
    const query = vi.fn(async (statement: string, _values?: unknown[]) => {
      if (statement.includes("SELECT id, attempt_count AS")) {
        return {
          rows: [
            {
              id: "job-1",
              attemptCount: 2,
              maxAttempts: 5,
              cancelRequestedAt: null,
              queueRunId: "run-1",
            },
          ],
        };
      }
      if (statement.includes("UPDATE jobs SET state = $2")) return { rows: [terminalJob] };
      return { rows: [], rowCount: 1 };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    await finishJob(pool, {
      organizationId: "organization",
      jobId: "job-1",
      workerId: "worker-1",
      leaseToken: "lease-token",
      state: "succeeded",
    });

    const attemptUpdateIndex = query.mock.calls.findIndex(([statement]) =>
      statement.includes("UPDATE job_attempts SET state = $3"),
    );
    const runUpdateIndex = query.mock.calls.findIndex(([statement]) =>
      statement.includes("UPDATE queue_runs"),
    );
    expect(runUpdateIndex).toBeGreaterThan(attemptUpdateIndex);
    expect(query.mock.calls[runUpdateIndex]?.[0]).toContain("SUM(EXTRACT(EPOCH FROM");
    expect(query.mock.calls[runUpdateIndex]?.[0]).toContain("attempt.queue_run_id = $2");
    expect(query.mock.calls[runUpdateIndex]?.[0]).toContain("ON CONFLICT (queue_run_id, job_id)");
    expect(query.mock.calls[runUpdateIndex]?.[0]).toMatch(
      /total_execution_ms \+\s+\(SELECT execution_ms FROM upserted\)/,
    );
    expect(query.mock.calls[runUpdateIndex]?.[0]).toContain(
      "CASE WHEN EXISTS (SELECT 1 FROM previous) THEN 0 ELSE 1 END",
    );
  });
});
