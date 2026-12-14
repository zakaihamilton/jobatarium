import { createHmac } from "node:crypto";
import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatchSystemConceptsCallbacks } from "./systemconcepts-callback";

const callbackUrl = "https://systemconcepts.example.test/jobatarium/callback";
const callbackSecret = "callback-test-secret";

function pendingJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-123",
    organizationId: "org-456",
    handler: "screens.session-metadata.process",
    state: "succeeded",
    attemptNumber: 1,
    attemptCount: 1,
    payload: {
      arguments: { sourceKey: "english/session-1" },
      systemConcepts: {
        completionTarget: "systemconcepts",
        requesterId: "requester-789",
        sessionId: "2026-12-13 Session 1",
      },
    },
    result: {
      structuredContent: {
        summaryText: "A useful summary.",
        tags: ["english", "interview"],
      },
    },
    errorMessage: null,
    ...overrides,
  };
}

describe("System Concepts callbacks", () => {
  const query = vi.fn();
  const pool = { query } as unknown as Pool;
  const fetchMock = vi.fn();

  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_URL", callbackUrl);
    vi.stubEnv("SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_SECRET", callbackSecret);
  });

  async function dispatch(job: ReturnType<typeof pendingJob>) {
    query.mockResolvedValueOnce({ rows: [job] });
    const result = await dispatchSystemConceptsCallbacks(pool, job.id);
    expect(result).toEqual({ checked: 1, delivered: 1 });
    expect(fetchMock).toHaveBeenCalledOnce();
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = String(request.body);
    const signature = createHmac("sha256", callbackSecret).update(body).digest("hex");
    expect((request.headers as Record<string, string>)["x-jobatarium-signature"]).toBe(
      `sha256=${signature}`,
    );
    return JSON.parse(body) as Record<string, unknown>;
  }

  it("keeps the transcription refresh callback contract unchanged", async () => {
    const body = await dispatch(
      pendingJob({
        handler: "screens.transcriber.process",
        result: { ignored: true },
      }),
    );

    expect(body).toEqual({
      jobId: "job-123",
      organizationId: "org-456",
      requesterId: "requester-789",
      group: "english",
      sessionId: "2026-12-13 Session 1",
    });
  });

  it("forwards successful metadata result fields and callback identity", async () => {
    const body = await dispatch(pendingJob());

    expect(body).toEqual({
      jobId: "job-123",
      organizationId: "org-456",
      requesterId: "requester-789",
      group: "english",
      sessionId: "2026-12-13 Session 1",
      completionKind: "metadata",
      status: "completed",
      summaryText: "A useful summary.",
      tags: ["english", "interview"],
    });
  });

  it.each([
    ["missing output", null],
    ["missing summary", { tags: ["english"] }],
    ["malformed tags", { summaryText: "A useful summary.", tags: ["english", 7] }],
  ])("reports %s as failed metadata with the source key", async (_label, result) => {
    const body = await dispatch(pendingJob({ result }));

    expect(body).toMatchObject({
      completionKind: "metadata",
      status: "failed",
      sourceKey: "english/session-1",
      error: expect.any(String),
    });
    expect((body.error as string).length).toBeLessThanOrEqual(500);
  });

  it("forwards a failed retry attempt and bounds its original error", async () => {
    const originalError = `metadata error ${"x".repeat(800)}`;
    const body = await dispatch(
      pendingJob({
        state: "failed",
        attemptNumber: 2,
        attemptCount: 2,
        result: null,
        errorMessage: originalError,
      }),
    );

    expect(body).toMatchObject({
      jobId: "job-123",
      organizationId: "org-456",
      requesterId: "requester-789",
      group: "english",
      sessionId: "2026-12-13 Session 1",
      completionKind: "metadata",
      status: "failed",
      sourceKey: "english/session-1",
      error: originalError.slice(0, 500),
    });
    expect((body.error as string).length).toBe(500);
  });
});
