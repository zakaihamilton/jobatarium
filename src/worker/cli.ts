import { randomBytes } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { loadWorkerConfig, loadWorkerConfigTemplate, workerConfigSchema } from "./config";
import { runWorker } from "./runner";

const usage = "Usage: pnpm worker [pair <code> [--template <path>] [--output <path>]]";

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function pairWorker(args: string[]) {
  const code = args[0];
  if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error(usage);
  let templatePath = "./jobatarium.worker.template.json";
  let outputPath = process.env.JOBATARIUM_WORKER_CONFIG ?? "./jobatarium.worker.json";
  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    const value = args[index + 1];
    if (!value) throw new Error(usage);
    if (option === "--template") templatePath = value;
    else if (option === "--output") outputPath = value;
    else throw new Error(usage);
    index += 1;
  }

  const template = await loadWorkerConfigTemplate(resolve(templatePath));
  const output = resolve(outputPath);
  const temporaryOutput = resolve(
    dirname(output),
    `.${basename(output)}.${randomBytes(8).toString("hex")}.tmp`,
  );
  const file = await open(temporaryOutput, "wx", 0o600);
  let saved = false;
  try {
    const response = await fetch(new URL("/api/workers/pair", template.apiUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(15_000),
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        isJsonObject(data) && typeof data.error === "string"
          ? data.error
          : "Could not redeem the worker pairing code.";
      throw new Error(message);
    }
    if (
      !isJsonObject(data) ||
      data.organizationId !== template.organizationId ||
      typeof data.workerId !== "string" ||
      typeof data.token !== "string"
    ) {
      throw new Error("The pairing server returned an invalid worker credential.");
    }
    const config = workerConfigSchema.parse({ ...template, token: data.token });
    await file.writeFile(`${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8" });
    await file.close();
    await rename(temporaryOutput, output);
    saved = true;
    process.stdout.write(`[worker] Saved credentials for worker ${data.workerId} to ${output}.\n`);
    process.stdout.write("[worker] Start it with pnpm worker.\n");
  } finally {
    await file.close().catch(() => undefined);
    if (!saved) await rm(temporaryOutput, { force: true });
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "pair") {
    await pairWorker(args);
    return;
  }
  if (command) throw new Error(usage);
  const configPath = resolve(process.env.JOBATARIUM_WORKER_CONFIG ?? "./jobatarium.worker.json");
  const config = await loadWorkerConfig(configPath);
  await runWorker(config);
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    `[worker] ${error instanceof Error ? error.message : "Could not start worker."}\n`,
  );
  process.exitCode = 1;
}
