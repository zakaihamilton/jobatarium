import { resolve } from "node:path";
import { loadWorkerConfig } from "./config";
import { runWorker } from "./runner";

const configPath = resolve(process.env.JOBATARIUM_WORKER_CONFIG ?? "./jobatarium.worker.json");
try {
  const config = await loadWorkerConfig(configPath);
  await runWorker(config);
} catch (error) {
  process.stderr.write(
    `[worker] ${error instanceof Error ? error.message : "Could not start worker."}\n`,
  );
  process.exitCode = 1;
}
