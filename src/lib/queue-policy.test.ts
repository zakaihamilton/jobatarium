import { describe, expect, it } from "vitest";
import { MAX_ARTIFACT_BYTES, MULTIPART_PART_BYTES } from "./artifact-limits";
import { retryDelayMs } from "./queue-policy";

describe("queue retry policy", () => {
  it("uses exponential delays capped at five minutes", () => {
    expect([1, 2, 3, 4, 5, 8].map((attempt) => retryDelayMs(attempt))).toEqual([
      5_000, 10_000, 20_000, 40_000, 80_000, 300_000,
    ]);
  });

  it("keeps artifact uploads within the configured multipart envelope", () => {
    expect(MAX_ARTIFACT_BYTES).toBe(1024 ** 3);
    expect(Math.ceil(MAX_ARTIFACT_BYTES / MULTIPART_PART_BYTES)).toBe(128);
    expect(MULTIPART_PART_BYTES).toBeGreaterThanOrEqual(5 * 1024 * 1024);
  });
});
