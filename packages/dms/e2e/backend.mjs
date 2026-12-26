import { buildChangedSince, missingBuildRoot } from "./build-inputs.mjs";
import { awaitDashboard } from "./dashboard.mjs";
import { apiTargetFile, readTarget, writeTarget } from "./forwarder.mjs";
import { dropDatabase } from "./mongo.mjs";
import { resolutionFolders } from "./launch.mjs";
import { isPostgres } from "./postgres.mjs";
import { killRecorded, stopRecorded } from "./processes.mjs";
import {
  ensureApi,
  launchBackend,
  liveBackends,
  record,
  runBackendMode,
  startBackend,
} from "./stack.mjs";
import { recordTiming, stopwatch, timed } from "./timing.mjs";
import { waitForBackend } from "./waits.mjs";

/** @typedef {import("./run-state.mjs").RunState} RunState */
/** @typedef {import("./run-state.mjs").BackendRecord} BackendRecord */
/** @typedef {import("./run-state.mjs").BackendMode} BackendMode */

/**
 * Refuses a run whose backend holds the API port itself: an older e2e kit
 * started it, with no forwarder to move the API between
 * backends.
 *
 * @param {RunState} state The run
 * @throws When an older e2e kit started the run
 */
export function assertForwardedRun(state) {
  if (
    state.processes.some(
      (entry) => entry.name === "backend" && entry.port === state.apiPort,
    )
  ) {
    throw new Error(
      "this run was started by an older e2e kit; start a new run",
    );
  }
}

/**
 * Stops the backend and starts it again on `state.database`, as a deploy or
 * a crash would, from the run's build or another one (`build`, the base
 * version's). The API keeps its port and reaches the new backend once it
 * answers. A backend whose pid now runs another process has exited, and
 * nothing is stopped for it. The new backend runs in the stopped one's mode,
 * so a restart inside a journey keeps the mode the journey asked for.
 *
 * @param {RunState} state The run
 * @param {{ playground: string, cwd: string, moduleRoot: string }} [build] Another build to start
 * @returns {Promise<void>} Resolves once the backend answers again
 */
export async function restartBackend(state, build) {
  const backend = state.processes.find((entry) => entry.name === "backend");
  if (backend) {
    await timed(state, "backend-stop", () => stopRecorded([backend]));
  }
  await timed(state, "backend-start", () =>
    startBackend(state, build, backend?.mode),
  );
}

/**
 * Drops the databases the run no longer uses: neither the one it serves
 * nor the one `up` started on, which `down` drops, as it does every schema
 * of a run on PostgreSQL.
 *
 * @param {RunState} state
 * @param {string[]} databases
 */
async function dropUnused(state, databases) {
  if (isPostgres(state.mongoUrl)) return;
  for (const database of new Set(databases)) {
    if (database === state.databasePrefix || database === state.database) {
      continue;
    }
    await dropDatabase(state.mongoUrl, database, resolutionFolders(state));
  }
}

/**
 * Kills backends without a grace period, each only while its pid still
 * runs the backend recorded, timed as `backend-stop` when there is one.
 *
 * @param {RunState} state
 * @param {BackendRecord[]} backends
 */
async function killBackends(state, backends) {
  if (backends.length === 0) return;
  await timed(state, "backend-stop", () => killRecorded(backends));
}

/**
 * Kills backends, then drops their databases.
 *
 * @param {RunState} state
 * @param {BackendRecord[]} backends
 */
async function retire(state, backends) {
  await killBackends(state, backends);
  await dropUnused(
    state,
    backends.map((backend) => backend.database),
  );
}

/**
 * The suffix after `suffix`: its trailing number plus one, padded alike
 * (`j004` after `j003`), or `null` when it ends in no number.
 *
 * @param {string} suffix A database suffix
 * @returns {string | null} The next one
 */
function nextSuffix(suffix) {
  const match = /^(.*?)(\d+)$/.exec(suffix);
  if (!match) return null;
  const [, stem, digits] = match;
  return `${stem}${String(Number(digits) + 1).padStart(digits.length, "0")}`;
}

/**
 * Whether a standby can take over `database` in `mode`: it was started on
 * it in that mode, it answers, and nothing of the run's build changed since
 * it started. The wait is timed as `standby-promote`, failed when the
 * standby is not taken.
 *
 * @param {RunState} state
 * @param {BackendRecord} standby
 * @param {{ database: string, mode: BackendMode }} wanted
 * @returns {Promise<boolean>}
 */
async function fits(state, standby, { database, mode }) {
  if (standby.database !== database) return false;
  if ((standby.mode ?? "production") !== mode) return false;
  const stop = stopwatch();
  const answers = await waitForBackend(standby).then(
    () => true,
    () => false,
  );
  const fit = answers && buildChangedSince(state, standby.startedAt) === null;
  recordTiming(state, "standby-promote", stop(), fit);
  return fit;
}

/**
 * A backend that answers on `database` in `mode`: the standby when it fits
 * and `standby` allows it, else one started now. Every other backend the API
 * does not forward to is killed first and its database dropped.
 *
 * @param {RunState} state
 * @param {{ database: string, mode: BackendMode, standby: boolean }} wanted
 * @returns {Promise<BackendRecord>}
 */
async function backendOn(state, wanted) {
  const { database, mode } = wanted;
  const target = readTarget(apiTargetFile(state.dir));
  const spares = liveBackends(state).filter(
    (backend) => backend.port !== target,
  );
  const standby = wanted.standby
    ? spares.find((backend) => backend.database === database)
    : undefined;
  if (standby && (await fits(state, standby, wanted))) {
    await retire(
      state,
      spares.filter((backend) => backend !== standby),
    );
    return standby;
  }
  await retire(state, spares);
  return timed(state, "backend-start", async () => {
    const backend = await launchBackend(state, database, undefined, mode);
    await waitForBackend(backend);
    return backend;
  });
}

/**
 * Moves the run onto an empty database of its own, `<prefix>_<suffix>`,
 * served by a backend that has served nothing else: not onboarded, no user,
 * no session, nothing in memory. That backend is the standby the previous
 * call started when it was started on this database in `mode`, answers, and
 * nothing of the build changed since it started; else one started now. The
 * API points at it before every other backend is killed. Then the standby
 * for the next suffix starts in the run's mode, unless the run was started
 * with `--no-standby`, and the previous journey database is dropped, so a
 * long run does not exhaust mongod's file handles; its evidence stays.
 * With `standby: false` no standby takes the database and none starts for
 * the next suffix, so no backend but the one served boots while it is used.
 *
 * @param {RunState} state The run
 * @param {string} suffix What tells the database apart, such as `j003`
 * @param {{ backend?: BackendMode, standby?: boolean }} [pins] How its backend runs, the run's mode by default, and whether a standby takes it and starts after it, true by default
 * @returns {Promise<string>} The database now in use
 * @throws When an older e2e kit started the run, or a folder of the run's build is missing (a build runs), before it starts or stops anything
 */
export async function freshDatabase(
  state,
  suffix,
  { backend: mode = runBackendMode(state), standby = true } = {},
) {
  assertForwardedRun(state);
  const missing = missingBuildRoot(state);
  if (missing) {
    throw new Error(
      `${missing} is missing: the build is not done; finish it, then try again`,
    );
  }
  const previous = state.database;
  const database = `${state.databasePrefix}_${suffix}`;
  const backend = await backendOn(state, { database, mode, standby });
  await ensureApi(state);
  writeTarget(apiTargetFile(state.dir), backend.port);
  Object.assign(state, { database, tokens: {}, accounts: {} });
  record(state, backend);
  const replaced = liveBackends(state).filter(
    (other) => other.pid !== backend.pid,
  );
  await killBackends(state, replaced);
  const next = standby && !state.noStandby ? nextSuffix(suffix) : null;
  if (next) {
    await timed(state, "standby-start", () =>
      launchBackend(state, `${state.databasePrefix}_${next}`),
    );
  }
  await dropUnused(state, [
    previous,
    ...replaced.map((other) => other.database),
  ]);
  await awaitDashboard(state);
  return database;
}
