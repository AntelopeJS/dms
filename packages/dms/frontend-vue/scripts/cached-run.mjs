import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CACHE_FOLDER = "node_modules/.cache";

/**
 * What decides a tool's verdict on a file beside the file itself and what the
 * tool's own cache key holds (its version, Node's and the resolved options,
 * where a plugin counts by its name and version alone).
 *
 * @type {Readonly<Record<string, string[]>>}
 */
const INPUTS = {
  eslint: [
    "../../../pnpm-lock.yaml",
    "eslint.config.mjs",
    "scripts",
    "../../dms-eslint-plugin/src",
  ],
  prettier: ["../../../pnpm-lock.yaml"],
};

/**
 * @param {string} path A file or a folder
 * @returns {string[]} The files it holds, sorted
 */
function filesOf(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { recursive: true, encoding: "utf8" })
    .sort()
    .map((entry) => join(path, entry))
    .filter((entry) => statSync(entry).isFile());
}

/**
 * Runs ESLint or Prettier on the layer and reuses the results of the last run
 * for the files whose content has not changed. A change to one of the tool's
 * `INPUTS` starts a new cache.
 */
const [tool, ...args] = process.argv.slice(2);
const inputs = INPUTS[tool];
if (!inputs) throw new Error(`usage: cached-run.mjs <eslint|prettier> <args>`);

process.chdir(ROOT);
const hash = createHash("sha256");
for (const file of inputs.flatMap(filesOf)) {
  hash.update(`${file}\0`).update(readFileSync(file)).update("\0");
}
const cache = `${tool}-${hash.digest("hex").slice(0, 16)}`;
mkdirSync(CACHE_FOLDER, { recursive: true });
for (const entry of readdirSync(CACHE_FOLDER)) {
  if (entry.startsWith(`${tool}-`) && entry !== cache) {
    rmSync(join(CACHE_FOLDER, entry), { recursive: true, force: true });
  }
}
const { status } = spawnSync(
  tool,
  [
    ...args,
    "--cache",
    "--cache-strategy",
    "content",
    "--cache-location",
    `${CACHE_FOLDER}/${cache}`,
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);
process.exitCode = status ?? 1;
