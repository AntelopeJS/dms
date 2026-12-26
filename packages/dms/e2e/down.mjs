import { existsSync, rmSync } from "node:fs";
import { dashboardModulesFile } from "./dashboard.mjs";
import { apiTargetFile } from "./forwarder.mjs";
import { isSameProcess } from "./identity.mjs";
import { stopRecorded } from "./processes.mjs";
import { backendsFolder, saveRun } from "./run-state.mjs";
import { dropRunData, liveBackends } from "./stack.mjs";

/**
 * Stops every process the run recorded, every backend it started and their
 * descendants, each only while its pid still runs the process the run
 * started, drops the run's databases, and removes everything but
 * `evidence/`, `logs/` and `run.json`, from which the secrets and passwords
 * are removed.
 *
 * @param {import("./run-state.mjs").RunState} state The run
 * @returns {Promise<string[]>} One line per action
 */
export async function down(state) {
  const browser = state.browser ? [state.browser] : [];
  const app = state.processes.filter((entry) => entry.name !== "mongod");
  const lines = await stopRecorded([
    ...app,
    ...browser,
    ...liveBackends(state),
  ]);
  const mongod = state.processes.find((entry) => entry.name === "mongod");
  if (mongod && !isSameProcess(mongod)) {
    lines.push(`mongod already stopped; its data goes with ${state.mongo}`);
  } else if (state.mongoUrl) {
    lines.push(...(await dropRunData(state)));
  }
  lines.push(...(await stopRecorded(state.processes)));
  for (const folder of [
    state.root,
    state.home,
    state.mongo,
    state.baseRoot,
    state.cache,
    apiTargetFile(state.dir),
    dashboardModulesFile(state.dir),
    backendsFolder(state.dir),
  ]) {
    if (folder && existsSync(folder)) {
      rmSync(folder, { recursive: true, force: true });
      lines.push(`removed ${folder}`);
    }
  }
  state.processes = [];
  state.mongoUrl = "";
  state.browser = undefined;
  state.secrets = {};
  state.adminPassword = "";
  state.tokens = {};
  state.ready = false;
  saveRun({
    ...state,
    accounts: Object.fromEntries(
      Object.entries(state.accounts ?? {}).map(([name, account]) => [
        name,
        { email: account.email },
      ]),
    ),
    stoppedAt: new Date().toISOString(),
  });
  return [...new Set(lines)];
}
