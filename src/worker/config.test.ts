import { describe, expect, it } from "vitest";
import { workerConfigSchema } from "./config";

const defaults = {
  apiUrl: "http://localhost:3000",
  organizationId: "b031a880-25fc-4cdf-9c92-41f7a98eeb67",
  token: "a-long-test-worker-token-value",
};

describe("local worker configuration", () => {
  it("accepts the demo handler with safe runtime defaults", () => {
    const result = workerConfigSchema.parse({
      ...defaults,
      handlers: [{ kind: "demo.echo", handler: "demo.echo" }],
    });
    expect(result.concurrency).toBe(1);
    expect(result.leaseSeconds).toBe(60);
  });

  it("rejects Ollama URLs outside loopback", () => {
    const result = workerConfigSchema.safeParse({
      ...defaults,
      handlers: [
        {
          kind: "ollama",
          handler: "ollama.generate",
          url: "https://ollama.example.com",
          models: ["qwen"],
          defaultModel: "qwen",
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a default model that is not allowlisted", () => {
    const result = workerConfigSchema.safeParse({
      ...defaults,
      handlers: [
        {
          kind: "ollama",
          handler: "ollama.generate",
          url: "http://localhost:11434",
          models: ["qwen"],
          defaultModel: "llama",
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("allows only named MCP stdio tools in the local config", () => {
    const result = workerConfigSchema.parse({
      ...defaults,
      handlers: [
        {
          kind: "mcp",
          serverId: "notes",
          command: "node",
          args: ["./notes-server.mjs"],
          tools: [{ handler: "mcp.notes.search", tool: "search_notes" }],
        },
      ],
    });
    expect(result.handlers[0]?.kind).toBe("mcp");
  });
});
