import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/openapi.json/route";
import { buildOpenApiSpec } from "@/lib/openapi/spec";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");

describe("OpenAPI specification", () => {
  it("matches committed openapi.json without drift", () => {
    const committed = JSON.parse(readFileSync(join(REPO_ROOT, "openapi.json"), "utf8"));
    expect(committed).toEqual(buildOpenApiSpec());
  });

  it("serves OpenAPI 3.1 from GET /api/openapi.json", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.openapi).toBe("3.1.0");
    expect(body).toEqual(buildOpenApiSpec());
  });
});
