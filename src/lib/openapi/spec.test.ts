import { describe, expect, it } from "vitest";
import { buildOpenApiSpec } from "./spec";

describe("OpenAPI 3.1 spec", () => {
  it("documents the idempotency header only where the server supports it", () => {
    const spec = buildOpenApiSpec();
    expect(spec.components.parameters.IdempotencyKey).toEqual({
      name: "Idempotency-Key",
      in: "header",
      required: false,
      description:
        "Optional key for job submission retries. Reusing a key within an organization returns the existing job.",
      schema: {
        type: "string",
        minLength: 1,
        maxLength: 128,
        pattern: "^[A-Za-z0-9._:-]+$",
      },
    });
    const operationsWithHeader: string[] = [];
    for (const [path, pathItem] of Object.entries(spec.paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!operation || typeof operation !== "object") continue;
        const op = operation as { parameters?: Array<{ $ref?: string }> };
        if (
          (op.parameters ?? []).some(
            (param) => param.$ref === "#/components/parameters/IdempotencyKey",
          )
        ) {
          operationsWithHeader.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    expect(operationsWithHeader).toEqual(["POST /api/jobs"]);
  });

  it("defines RFC 9457 Problem Details ErrorResponse schema", () => {
    const spec = buildOpenApiSpec();
    const errorSchema = spec.components.schemas.ErrorResponse as {
      type: string;
      required: string[];
      properties: Record<string, { type: string }>;
    };

    expect(errorSchema.type).toBe("object");
    expect(errorSchema.required).toEqual(["type", "title", "status", "retryable"]);
    expect(Object.keys(errorSchema.properties)).toEqual(
      expect.arrayContaining([
        "type",
        "title",
        "status",
        "detail",
        "instance",
        "retryable",
        "traceId",
        "error",
      ]),
    );
  });
});
