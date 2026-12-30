import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const revision = process.argv[2];
if (!revision || !/^[1-9]\d*$/.test(revision))
  throw new Error(
    "Usage: node scripts/vendor-ui-preview.mjs <snapshot-number> [kit-directory] [repnix-directory]",
  );
const root = process.cwd();
const sources = [
  {
    name: "ui-preview-kit",
    dir: path.resolve(root, process.argv[3] ?? "../ui-preview-kit"),
    section: "dependencies",
  },
  {
    name: "repnix",
    dir: path.resolve(root, process.argv[4] ?? "../repnix"),
    section: "devDependencies",
  },
];
const temporary = await mkdtemp(path.join(os.tmpdir(), "ui-preview-pack-"));
try {
  const manifestPath = path.join(root, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const snapshots = [];
  await mkdir(path.join(root, "vendor"), { recursive: true });
  for (const source of sources) {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const env = {
      ...process.env,
      npm_config_cache: path.join(temporary, "npm-cache"),
    };
    await exec(npm, ["run", "build"], { cwd: source.dir, env });
    const { stdout } = await exec(
      npm,
      ["pack", "--ignore-scripts", "--json", "--pack-destination", temporary],
      { cwd: source.dir, env },
    );
    const [{ filename }] = JSON.parse(stdout);
    const target = `${source.name}-ui-preview.${revision}.tgz`;
    const bytes = await readFile(path.join(temporary, filename));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const { stdout: commit } = await exec("git", ["rev-parse", "HEAD"], {
      cwd: source.dir,
    });
    const { stdout: status } = await exec("git", ["status", "--porcelain"], {
      cwd: source.dir,
    });
    await rename(path.join(temporary, filename), path.join(root, "vendor", target));
    manifest[source.section][source.name] = `file:vendor/${target}`;
    snapshots.push({
      name: source.name,
      file: target,
      sha256,
      sourceCommit: commit.trim(),
      sourceDirty: Boolean(status.trim()),
    });
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(
    path.join(root, "vendor", "manifest.json"),
    `${JSON.stringify(snapshots, null, 2)}\n`,
  );
  console.log(
    "Snapshots written. Run pnpm install --no-frozen-lockfile, review the lockfile, and remove older snapshots.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
