import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FOLDERS = ["src/test", "scripts", "e2e", "frontend-vue/tests"];
const SKIPPED = new Set(["node_modules", "dist", ".antelope"]);
const SOURCE = /\.(?:mjs|cjs|js|ts)$/u;
const LISTEN_ZERO = /\.listen\(\s*0\b/gu;
const WINDOW = 400;
const FREED_AFTER_ADDRESS = /\.address\(\)(?:(?!=>|\bclose:)[^])*?\.close\(/u;
const GUARD = "scripts/kernel-port-handoff.test.mjs";
const ALLOCATOR = "e2e/processes.mjs";

/**
 * Whether a source hands out a port it freed: a server listens on port 0, then
 * reads its address and closes before any callback of its own, so the port it reports is
 * free for any process, a child included, to take before the new owner listens
 * on it. The kit's `restartablePort` is the one allocator that hands a port
 * to a child.
 *
 * @param {string} source A file's text
 * @returns {number[]} The 1-based line of each `listen(0)` whose server closes after reading its address
 */
export function freedPortLines(source) {
  /** @type {number[]} */
  const lines = [];
  for (const match of source.matchAll(LISTEN_ZERO)) {
    if (
      FREED_AFTER_ADDRESS.test(
        source.slice(match.index, match.index + WINDOW).split("\n}")[0],
      )
    ) {
      lines.push(source.slice(0, match.index).split("\n").length);
    }
  }
  return lines;
}

/**
 * @param {string} dir A folder
 * @returns {string[]} Every source file under it
 */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.has(entry.name)) return [];
    if (entry.isDirectory()) return sources(join(dir, entry.name));
    return SOURCE.test(entry.name) ? [join(dir, entry.name)] : [];
  });
}

/**
 * @param {string} [root] The package's folder
 * @returns {string[]} Each `file:line` of the test processes' sources that frees a port and hands it on
 */
export function freedPortHandoffs(root = ROOT) {
  return FOLDERS.flatMap((folder) => {
    try {
      return sources(join(root, folder));
    } catch {
      return [];
    }
  })
    .map((file) => relative(root, file).split(sep).join("/"))
    .filter((file) => ![ALLOCATOR, GUARD].includes(file))
    .flatMap((file) =>
      freedPortLines(readFileSync(join(root, file), "utf8")).map(
        (line) => `${file}:${line}`,
      ),
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const offenders = freedPortHandoffs();
  if (offenders.length > 0) {
    console.error(
      `A port freed after listen(0) is not a port to hand on; use restartablePort of e2e/processes.mjs:\n${offenders.join("\n")}`,
    );
    process.exit(1);
  }
}
