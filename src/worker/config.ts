import { readFile } from "node:fs/promises";
import { z } from "zod";

const localOrHttpsUrl = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    const clean =
      url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
    return (
      clean &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname)))
    );
  }, "Use HTTPS or a loopback HTTP address.");

const base = z.object({
  apiUrl: localOrHttpsUrl,
  organizationId: z.string().uuid(),
  token: z.string().min(20).max(4096),
  pollIntervalMs: z.number().int().min(500).max(60_000).default(5_000),
  heartbeatSeconds: z.number().int().min(5).max(120).default(20),
  leaseSeconds: z.number().int().min(15).max(300).default(60),
  concurrency: z.number().int().min(1).max(16).default(1),
});

const demoHandler = z.object({ kind: z.literal("demo.echo"), handler: z.literal("demo.echo") });
const ollamaHandler = z
  .object({
    kind: z.literal("ollama"),
    handler: z.literal("ollama.generate"),
    url: localOrHttpsUrl,
    models: z.array(z.string().min(1).max(120)).min(1).max(100),
    defaultModel: z.string().min(1).max(120),
  })
  .refine(
    (config) => config.models.includes(config.defaultModel),
    "defaultModel must be included in models.",
  )
  .refine(
    (config) => ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(config.url).hostname),
    "Ollama must use a loopback URL.",
  );
const mcpHandler = z.object({
  kind: z.literal("mcp"),
  serverId: z.string().regex(/^[a-zA-Z0-9._-]{1,64}$/),
  command: z.string().min(1).max(256),
  args: z.array(z.string().max(2048)).max(64).default([]),
  env: z.record(z.string(), z.string()).default({}),
  cwd: z.string().max(1024).optional(),
  outputRoots: z.array(z.string().min(1).max(1024)).max(32).default([]),
  tools: z
    .array(
      z.object({
        handler: z.string().regex(/^[a-z][a-z0-9_.-]{1,127}$/),
        tool: z.string().min(1).max(128),
      }),
    )
    .min(1)
    .max(100),
});

const handlersSchema = z
  .array(z.discriminatedUnion("kind", [demoHandler, ollamaHandler, mcpHandler]))
  .min(1);

export const workerConfigTemplateSchema = base.omit({ token: true }).extend({
  handlers: handlersSchema,
});
export const workerConfigSchema = workerConfigTemplateSchema.extend({
  token: z.string().min(20).max(4096),
});
export type WorkerConfig = z.infer<typeof workerConfigSchema>;
export type WorkerConfigTemplate = z.infer<typeof workerConfigTemplateSchema>;
export type ConfiguredHandler = WorkerConfig["handlers"][number];

async function loadJson(path: string): Promise<unknown> {
  const content = await readFile(path, "utf8");
  return JSON.parse(content) as unknown;
}

function validateUniqueHandlers(handlers: WorkerConfig["handlers"]) {
  const seen = new Set<string>();
  for (const handler of handlers) {
    const names =
      handler.kind === "mcp" ? handler.tools.map((item) => item.handler) : [handler.handler];
    for (const name of names) {
      if (seen.has(name)) throw new Error(`Duplicate configured handler: ${name}`);
      seen.add(name);
    }
  }
}

export async function loadWorkerConfig(path: string): Promise<WorkerConfig> {
  const config = workerConfigSchema.parse(await loadJson(path));
  validateUniqueHandlers(config.handlers);
  return config;
}

export async function loadWorkerConfigTemplate(path: string): Promise<WorkerConfigTemplate> {
  const config = workerConfigTemplateSchema.parse(await loadJson(path));
  validateUniqueHandlers(config.handlers);
  return config;
}
