import { existsSync, readFileSync, statSync } from "node:fs";

/** @typedef {{ log: string, offset: number }} LogMark A log and its size at some moment */

const FALLBACK = "SSR render failed";
const EXCERPT_LINES = 10;

/**
 * Where the log of the run's dashboard ends now.
 *
 * @param {Pick<import("./run-state.mjs").RunState, "processes">} state The run
 * @returns {LogMark | undefined} The mark, none when the run records no dashboard
 */
export function frontendLogMark(state) {
  const frontend = state.processes.find((entry) => entry.name === "frontend");
  if (!frontend) return undefined;
  const offset = existsSync(frontend.log) ? statSync(frontend.log).size : 0;
  return { log: frontend.log, offset };
}

/**
 * The first server render the dashboard failed after `mark`, which it then
 * left to the browser: its log line and the lines after it, at most 10.
 *
 * @param {LogMark | undefined} mark Where the log ended when the journey began
 * @returns {string | null} The failure, naming the log, or null when the log holds none after `mark`
 */
export function ssrFallbackSince(mark) {
  if (!mark || !existsSync(mark.log)) return null;
  const lines = readFileSync(mark.log)
    .subarray(mark.offset)
    .toString("utf8")
    .split("\n");
  const at = lines.findIndex((line) => line.includes(FALLBACK));
  if (at === -1) return null;
  const excerpt = lines.slice(at, at + EXCERPT_LINES).join("\n");
  return `the dashboard failed a server render and fell back to client rendering; see ${mark.log}:\n${excerpt}`;
}
