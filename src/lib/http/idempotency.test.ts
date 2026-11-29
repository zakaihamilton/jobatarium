import { describe, expect, it } from "vitest";
import { InMemoryIdempotencyStore, withIdempotency } from "./idempotency";

describe("withIdempotency", () => {
  it("passes through requests without Idempotency-Key or with non-mutating methods", async () => {
    const store = new InMemoryIdempotencyStore();
    let calls = 0;

    const getReq = new Request("https://example.com/api/jobs", {
      method: "GET",
      headers: { "Idempotency-Key": "key-1" },
    });
    await withIdempotency(
      getReq,
      () => {
        calls += 1;
        return new Response("ok");
      },
      { store },
    );
    await withIdempotency(
      getReq,
      () => {
        calls += 1;
        return new Response("ok");
      },
      { store },
    );
    expect(calls).toBe(2);

    const postNoKey = new Request("https://example.com/api/jobs", { method: "POST" });
    await withIdempotency(
      postNoKey,
      () => {
        calls += 1;
        return new Response("created", { status: 201 });
      },
      { store },
    );
    expect(calls).toBe(3);
  });

  it("returns 400 Problem Details for invalid Idempotency-Key length", async () => {
    const store = new InMemoryIdempotencyStore();
    const emptyKeyReq = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { "Idempotency-Key": "   " },
    });
    const res1 = await withIdempotency(emptyKeyReq, () => new Response("ok"), { store });
    expect(res1.status).toBe(400);
    expect(res1.headers.get("Content-Type")).toBe("application/problem+json");

    const longKeyReq = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { "Idempotency-Key": "a".repeat(256) },
    });
    const res2 = await withIdempotency(longKeyReq, () => new Response("ok"), { store });
    expect(res2.status).toBe(400);
    expect(res2.headers.get("Content-Type")).toBe("application/problem+json");
  });

  it("replays cached response with Idempotency-Replayed header and scopes by method and pathname", async () => {
    const store = new InMemoryIdempotencyStore();
    let calls = 0;

    const makeReq = (url: string, method = "POST") =>
      new Request(url, {
        method,
        headers: { "Idempotency-Key": "same-key" },
      });

    const first = await withIdempotency(
      makeReq("https://example.com/api/jobs"),
      () => {
        calls += 1;
        return new Response(JSON.stringify({ id: calls }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      },
      { store },
    );
    expect(first.status).toBe(201);
    expect(first.headers.get("Idempotency-Replayed")).toBeNull();
    expect(await first.json()).toEqual({ id: 1 });

    const replay = await withIdempotency(
      makeReq("https://example.com/api/jobs"),
      () => {
        calls += 1;
        return new Response(JSON.stringify({ id: calls }), { status: 201 });
      },
      { store },
    );
    expect(replay.status).toBe(201);
    expect(replay.headers.get("Idempotency-Replayed")).toBe("true");
    expect(await replay.json()).toEqual({ id: 1 });
    expect(calls).toBe(1);

    const differentPath = await withIdempotency(
      makeReq("https://example.com/api/artifacts"),
      () => {
        calls += 1;
        return new Response(JSON.stringify({ id: calls }), { status: 201 });
      },
      { store },
    );
    expect(differentPath.headers.get("Idempotency-Replayed")).toBeNull();
    expect(await differentPath.json()).toEqual({ id: 2 });
    expect(calls).toBe(2);
  });

  it("returns 409 retryable Problem Details when key is in-flight", async () => {
    const store = new InMemoryIdempotencyStore();
    let releaseHandler!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });

    const req = () =>
      new Request("https://example.com/api/jobs", {
        method: "POST",
        headers: { "Idempotency-Key": "inflight-key" },
      });

    const firstPromise = withIdempotency(
      req(),
      async () => {
        await gate;
        return new Response("done", { status: 201 });
      },
      { store },
    );

    const conflict = await withIdempotency(req(), () => new Response("nope"), { store });
    expect(conflict.status).toBe(409);
    expect(conflict.headers.get("Content-Type")).toBe("application/problem+json");
    const body = (await conflict.json()) as { retryable: boolean };
    expect(body.retryable).toBe(true);

    releaseHandler();
    const first = await firstPromise;
    expect(first.status).toBe(201);
  });

  it("does not cache 5xx responses or thrown errors and releases the lock", async () => {
    const store = new InMemoryIdempotencyStore();
    const req = () =>
      new Request("https://example.com/api/jobs", {
        method: "POST",
        headers: { "Idempotency-Key": "retry-after-fail" },
      });

    const errRes = await withIdempotency(
      req(),
      () => new Response("server error", { status: 500 }),
      { store },
    );
    expect(errRes.status).toBe(500);

    await expect(
      withIdempotency(
        req(),
        () => {
          throw new Error("boom");
        },
        { store },
      ),
    ).rejects.toThrow("boom");

    const okRes = await withIdempotency(req(), () => new Response("ok", { status: 200 }), {
      store,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Idempotency-Replayed")).toBeNull();
  });
});
