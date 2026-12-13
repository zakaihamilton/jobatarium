import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { listJobs, type JobSortField } from "./jobs";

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
