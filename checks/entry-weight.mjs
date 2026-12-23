#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

/** The threshold `ajs dms build` warns at, in KB of Brotli, unless `DMS_ENTRY_WEIGHT_WARNING` says otherwise. */
const DEFAULT_KB = 60;
const NON_MODULE_OWNERS = new Set(["shared", "translations"]);
const LAZY_LIBRARIES = [
  { name: "zod", marker: "$ZodType" },
  { name: "libphonenumber-js", marker: "libphonenumber" },
];

const workspaceDir = process.argv[2];
if (!workspaceDir) {
  console.error("usage: entry-weight.mjs <workspaceDir>");
  process.exit(2);
}

const raw = process.env.DMS_ENTRY_WEIGHT_WARNING?.trim();
const thresholdKb = raw ? Number(raw) : DEFAULT_KB;
if (!Number.isFinite(thresholdKb) || thresholdKb < 0) {
  console.error(
    `DMS_ENTRY_WEIGHT_WARNING is not a size: ${JSON.stringify(raw)}`,
  );
  process.exit(2);
}

const client = join(workspaceDir, "dist", "client");
const recordPath = join(client, ".vite", "entry-weight.json");
if (!existsSync(recordPath)) {
  console.error(
    `No entry weight recorded at ${recordPath}: build with \`ajs dms build\` first`,
  );
  process.exit(2);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {value is string}
 */
const isString = (value) => typeof value === "string";

/**
 * @param {unknown} value
 * @returns {value is number}
 */
const isNumber = (value) => typeof value === "number";

/** @type {unknown} */
const parsed = JSON.parse(readFileSync(recordPath, "utf8"));
const files = isRecord(parsed) ? parsed["files"] : undefined;
const bytes = isRecord(parsed) ? parsed["bytes"] : undefined;
const owners = isRecord(parsed) ? parsed["owners"] : undefined;
if (
  !Array.isArray(files) ||
  !files.every(isString) ||
  !isNumber(bytes) ||
  !isRecord(owners)
) {
  console.error(`${recordPath} is not an entry weight record: build again`);
  process.exit(2);
}

/**
 * Brotli size of a file, from its `.br` sibling when the build wrote one.
 *
 * @param {string} file
 * @returns {number}
 */
const brotliSize = (file) => {
  const compressed = `${file}.br`;
  if (existsSync(compressed)) return statSync(compressed).size;
  return brotliCompressSync(readFileSync(file), {
    params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
  }).length;
};
const brotli = files.reduce(
  (sum, file) => sum + brotliSize(join(client, file)),
  0,
);
const ratio = bytes ? brotli / bytes : 0;
/** @param {number} bytes */
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

const shares = Object.entries(owners)
  .flatMap(([owner, size]) =>
    isNumber(size) ? [{ owner, brotli: Math.round(size * ratio) }] : [],
  )
  .sort((left, right) => right.brotli - left.brotli);

console.log(
  `Client entry ${kb(brotli)} Brotli, threshold ${thresholdKb} KB per module`,
);
for (const { owner, brotli: size } of shares)
  console.log(`  ${owner}  ${kb(size)}`);

const heavy =
  thresholdKb === 0
    ? []
    : shares.filter(
        (share) =>
          !NON_MODULE_OWNERS.has(share.owner) &&
          share.brotli > thresholdKb * 1024,
      );
for (const { owner, brotli: size } of heavy)
  console.error(
    `${owner} adds ${kb(size)} Brotli to the client entry, over ${thresholdKb} KB`,
  );

/**
 * @param {string} marker
 * @returns {string[]}
 */
const scriptsHolding = (marker) =>
  readdirSync(join(client, "assets"))
    .filter((file) => file.endsWith(".js"))
    .map((file) => `assets/${file}`)
    .filter((file) =>
      readFileSync(join(client, file), "utf8").includes(marker),
    );

const misplaced = LAZY_LIBRARIES.flatMap(({ name, marker }) => {
  const holders = scriptsHolding(marker);
  if (holders.length === 0)
    return `No script holds ${JSON.stringify(marker)}: pick another text that ${name} keeps once minified`;
  return holders.some((file) => files.includes(file))
    ? `${name} is in the client entry, which every page loads: import it only from code a page loads when it needs it`
    : [];
});
for (const problem of misplaced) console.error(problem);
process.exit(heavy.length || misplaced.length ? 1 : 0);
