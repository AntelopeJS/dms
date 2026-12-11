import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { decode, isNumber, recordOf } from "./json.mjs";

const USAGE =
  "usage: node weights.mjs <weights-out> <durations.json>...  (each file is a DMS_E2E_DURATIONS output)";

/**
 * The mean seconds per test or file over every run, to one decimal place,
 * sorted by key.
 *
 * @param {Record<string, number>[]} measurements One `{ key: seconds }` object per shard run
 * @returns {Record<string, number>}
 */
export function meanWeights(measurements) {
  /** @type {Map<string, number[]>} */
  const samples = new Map();
  for (const measurement of measurements) {
    for (const [file, seconds] of Object.entries(measurement)) {
      samples.set(file, [...(samples.get(file) ?? []), seconds]);
    }
  }
  return Object.fromEntries(
    [...samples]
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([file, seconds]) => [
        file,
        Math.round(
          (seconds.reduce((sum, value) => sum + value, 0) / seconds.length) *
            10,
        ) / 10,
      ]),
  );
}

/**
 * Reads the `DMS_E2E_DURATIONS` files and writes their mean seconds per test
 * to `output`, the `test-weights.json` the kit's shards read.
 *
 * @param {string} output The weights file to write
 * @param {string[]} durations The durations files
 */
export function writeMeanWeights(output, durations) {
  const weights = meanWeights(
    durations.map((file) =>
      decode(
        recordOf(isNumber),
        JSON.parse(readFileSync(file, "utf8")),
        file,
        "seconds per test",
      ),
    ),
  );
  writeFileSync(output, `${JSON.stringify(weights, null, 2)}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const [output, ...durations] = process.argv.slice(2);
  if (output === undefined || durations.length === 0) {
    process.stderr.write(`${USAGE}\n`);
    process.exit(1);
  }
  writeMeanWeights(output, durations);
}
