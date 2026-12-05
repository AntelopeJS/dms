import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const E2E = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = "port-callers.test.mjs";
const CALL = /(?<![\w.])restartablePort\(\s*([^)]*)/gu;

/**
 * @param {string} dir A folder
 * @returns {string[]} Every `.mjs` file under it, bar node_modules and the guard's own test
 */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === GUARD) return [];
    if (entry.isDirectory()) return sources(join(dir, entry.name));
    return entry.name.endsWith(".mjs") ? [join(dir, entry.name)] : [];
  });
}

/**
 * @returns {string[]} The files of the kit, outside processes.mjs, that name `freePort` in code
 */
export function freePortUsers() {
  return sources(E2E)
    .filter((file) => !file.endsWith("processes.mjs"))
    .filter((file) =>
      /\bfreePort\b/u.test(
        readFileSync(file, "utf8").replaceAll(
          /\/\*[\s\S]*?\*\/|\/\/.*$/gmu,
          "",
        ),
      ),
    )
    .map((file) => relative(E2E, file));
}

/**
 * @returns {string[]} Each call of `restartablePort` whose first argument is not `reservedPorts(...)`
 */
export function unreservedCalls() {
  /** @type {string[]} */
  const offenders = [];
  /** @param {string} file A source file */
  const own = (file) =>
    file.endsWith("processes.mjs") || file.endsWith("port-callers.mjs");
  for (const file of sources(E2E).filter((entry) => !own(entry))) {
    for (const match of readFileSync(file, "utf8").matchAll(CALL)) {
      if (!match[1].startsWith("reservedPorts(")) {
        offenders.push(`${relative(E2E, file)}: restartablePort(${match[1]}`);
      }
    }
  }
  return offenders;
}
