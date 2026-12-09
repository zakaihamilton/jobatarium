import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ConfiguredHandler } from "../config";

export type LocalArtifact = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  path: string;
};
type HandlerContext = {
  payload: Record<string, unknown>;
  artifacts: LocalArtifact[];
  signal: AbortSignal;
  log: (level: "info" | "warn" | "error", message: string) => void;
};
type HandlerResult = Record<string, unknown>;
type Handler = (context: HandlerContext) => Promise<HandlerResult>;

function mapHandlers(configured: ConfiguredHandler[]) {
  const registry = new Map<string, Handler>();
  for (const config of configured) {
    if (config.kind === "demo.echo") {
      registry.set(config.handler, async ({ payload, artifacts }) => ({
        echo: payload,
        artifacts: artifacts.map(({ id, fileName, contentType, sizeBytes }) => ({
          id,
          fileName,
          contentType,
          sizeBytes,
        })),
      }));
    } else if (config.kind === "ollama") {
      const localHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
        new URL(config.url).hostname,
      );
      if (!localHost) throw new Error(`Ollama handler ${config.handler} must use a loopback URL.`);
      registry.set(config.handler, async ({ payload, signal, log }) => {
        const model = typeof payload.model === "string" ? payload.model : config.defaultModel;
        if (!config.models.includes(model))
          throw new Error("Requested Ollama model is not on this worker's allowlist.");
        const prompt = payload.prompt;
        if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 200_000)
          throw new Error("Ollama jobs need a prompt under 200 KB.");
        const requestBody = {
          model,
          prompt,
          ...(typeof payload.system === "string"
            ? { system: payload.system.slice(0, 20_000) }
            : {}),
          stream: false,
          ...(typeof payload.options === "object" &&
          payload.options !== null &&
          !Array.isArray(payload.options)
            ? { options: payload.options }
            : {}),
        };
        log("info", `Sending a generation request to the local ${model} model.`);
        const response = await fetch(new URL("/api/generate", config.url), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]),
        });
        if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}.`);
        const result: unknown = await response.json();
        if (typeof result !== "object" || result === null)
          throw new Error("Ollama returned invalid JSON.");
        return result as HandlerResult;
      });
    } else {
      for (const mapping of config.tools) {
        registry.set(mapping.handler, async ({ payload, signal, log }) => {
          const transport = new StdioClientTransport({
            command: config.command,
            args: config.args,
            env: { ...getDefaultEnvironment(), ...config.env },
            cwd: config.cwd,
            stderr: "pipe",
          });
          let pendingStderr = "";
          const stderr = transport.stderr;
          stderr?.on("data", (chunk: Buffer | string) => {
            pendingStderr += String(chunk);
            const lines = pendingStderr.split(/\r?\n/);
            pendingStderr = lines.pop() ?? "";
            for (const line of lines) {
              if (line.trim())
                log(/\b(error|failed|exception)\b/i.test(line) ? "error" : "info", line);
            }
          });
          const closeOnAbort = () => {
            void transport.close().catch(() => undefined);
          };
          signal.addEventListener("abort", closeOnAbort, { once: true });
          if (signal.aborted) closeOnAbort();
          const client = new Client({ name: "jobatarium-worker", version: "0.1.0" });
          try {
            log("info", `Connecting to the MCP handler for tool ${mapping.tool}.`);
            await client.connect(transport);
            if (signal.aborted) throw new Error("Job stop requested.");
            log("info", `Calling MCP tool ${mapping.tool}.`);
            let result: Awaited<ReturnType<typeof client.callTool>>;
            try {
              result = await client.callTool(
                {
                  name: mapping.tool,
                  arguments:
                    typeof payload.arguments === "object" &&
                    payload.arguments !== null &&
                    !Array.isArray(payload.arguments)
                      ? (payload.arguments as Record<string, unknown>)
                      : {},
                },
                { timeout: 6 * 60 * 60 * 1000 },
              );
            } catch (error) {
              const detail = error instanceof Error ? error.message : "Unknown MCP call failure.";
              throw new Error(`MCP tool ${mapping.tool} call failed: ${detail}`, { cause: error });
            }
            if (pendingStderr.trim()) {
              const line = pendingStderr.trim();
              log(/\b(error|failed|exception)\b/i.test(line) ? "error" : "info", line);
            }
            if (signal.aborted) throw new Error("Job stop requested.");
            if (result.isError) {
              const errorText = result.content
                .filter((item) => item.type === "text")
                .map((item) => item.text)
                .filter(Boolean)
                .join("\n");
              throw new Error(
                `MCP tool ${mapping.tool} returned an error: ${errorText || "No error details were provided."}`,
              );
            }
            return { content: result.content, structuredContent: result.structuredContent ?? null };
          } finally {
            signal.removeEventListener("abort", closeOnAbort);
            await client.close().catch(() => undefined);
            await transport.close().catch(() => undefined);
          }
        });
      }
    }
  }
  return registry;
}

export function createHandlerRegistry(configured: ConfiguredHandler[]) {
  return mapHandlers(configured);
}
