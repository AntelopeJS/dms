import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadRun } from "../run-state.mjs";

/**
 * The processes recorded so far by the runs of a folder, a run that still
 * boots included.
 *
 * @param {string} runs The runs folder
 * @returns {import("../run-state.mjs").ProcessRecord[]} The processes
 */
export function recordedProcesses(runs) {
  return readdirSync(runs)
    .map((id) => join(runs, id))
    .filter((dir) => existsSync(join(dir, "run.json")))
    .flatMap((dir) => loadRun(dir).processes);
}
