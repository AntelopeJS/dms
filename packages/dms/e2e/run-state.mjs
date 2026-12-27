import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { platform, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describeFailure } from "./failure.mjs";
import { assertSameNamespaces } from "./identity.mjs";
import {
  arrayOf,
  decode,
  either,
  isBoolean,
  isNumber,
  isString,
  nullable,
  objectOf,
  oneOf,
  recordOf,
} from "./json.mjs";

const RUN_FILE = "run.json";
const REPLACE_RETRY_MS = 2_000;
const REPLACE_POLL_MS = 5;
const REPLACE_PAUSE = new Int32Array(new SharedArrayBuffer(4));
const ID_BYTES = 3;
const TIMESTAMP_LENGTH = 15;

/**
 * @typedef {{ name: string, pid: number, startTime?: number | null, command: string, cwd: string, log: string, startedAt: string, port?: number, mode?: BackendMode }} ProcessRecord A process the run started. `startTime` is when the kernel started it, in clock ticks since boot: `null` where /proc could not tell, absent in a record an older e2e kit wrote. Without it, `startedAt` tells the process apart. `mode` is a backend's, absent for production.
 * @typedef {ProcessRecord & { port: number }} ServerRecord
 * @typedef {ServerRecord & { database: string }} BackendRecord A backend the run started, with the database it serves
 * @typedef {"production" | "dev" | "watch"} BackendMode How a backend runs: `production` runs `ajs project start` on the build, `dev` runs `ajs project dev`, the runtime's development mode, which serves what only development serves, and `watch` runs `ajs project dev -w`, which also reloads a local module when its source changes. A run or a record without one runs production.
 * @typedef {{ email: string, password: string, userId?: string | null }} Account
 * @typedef {{ dir: string, root: string, home: string, logs: string, mongo: string, browser?: ServerRecord, evidence: string, cache: string, id: string, createdAt: string, environment: string, playground: string, moduleRoot: string, repo: string | null, headSha: string | null, renderer?: string, baseRef: string, apiPort: number, webPort: number, smtpPort: number, mail: string, apiUrl: string, webUrl: string, databasePrefix: string, database: string, mongoUrl: string, ownsMongo: boolean, secrets: Record<string, string>, adminPassword: string, extraEnv: Record<string, string>, processes: ProcessRecord[], namespaces?: import("./identity.mjs").Namespaces, noStandby?: boolean, frontendMode?: FrontendMode, backendMode?: BackendMode, buildRoots?: string[], accounts: Record<string, Account>, tokens: Record<string, string>, ready: boolean, error?: string, runPlayground?: string, baseRoot?: string, resetCount?: number, journeyCount?: number, frontendBuild?: FrontendBuild, bakedEnv?: Record<string, string> }} RunState
 * @typedef {"build" | "dev" | "none"} FrontendMode How the run serves its dashboard: `build` runs `ajs dms build` then `ajs dms start`, `dev` runs `ajs dms dev` on the sources, `none` serves no dashboard. A run without one serves a build.
 * @typedef {{ key: string | null, cached: boolean, reason?: string }} FrontendBuild The key of the inputs of the run's frontend build (null when it was not keyed), whether the build came from the build cache, and why the cache was not used or not filled when it should have been
 */

/**
 * Where runs are created: `--runs`, else `DMS_E2E_RUNS`, else
 * `<tmpdir>/dms-e2e`. A run holds a playground copy and its frontend
 * build, a few hundred megabytes, so prefer a folder on disk over a tmpfs.
 *
 * @param {string | undefined} option The `--runs` value
 * @returns {string} The absolute runs folder
 */
export function runsRoot(option) {
  return resolve(
    option ?? process.env.DMS_E2E_RUNS ?? join(tmpdir(), "dms-e2e"),
  );
}

/**
 * A new run id: the UTC time to the second and three random bytes, so two
 * runs started in the same second never share a folder or a database.
 *
 * @returns {string} The run id, such as `20261029T034501-a1b2c3`
 */
export function newRunId() {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .slice(0, TIMESTAMP_LENGTH);
  return `${stamp}-${randomBytes(ID_BYTES).toString("hex")}`;
}

/**
 * The folders of a run, all under its root.
 *
 * @param {string} dir The run root
 * @returns {{ dir: string, root: string, home: string, logs: string, mongo: string, evidence: string, cache: string }} The run's folders
 */
export function runPaths(dir) {
  return {
    dir,
    root: join(dir, "root"),
    home: join(dir, "home"),
    logs: join(dir, "logs"),
    mongo: join(dir, "mongo"),
    evidence: join(dir, "evidence"),
    cache: join(dir, "cache"),
  };
}

/**
 * The database a run owns: `verify_<run id>` with every character MongoDB
 * refuses in a name replaced.
 *
 * @param {string} id The run id
 * @returns {string} The database name
 */
export function databaseName(id) {
  return `verify_${id.replace(/[^A-Za-z0-9_]/g, "_")}`;
}

/**
 * The database suffix of a run's `count`th journey on a fresh database:
 * `j001` for the first.
 *
 * @param {number} count The journey's rank among the run's fresh databases, from 1
 * @returns {string} The suffix
 */
export function journeySuffix(count) {
  return `j${String(count).padStart(3, "0")}`;
}

/**
 * Creates the folders of a new run.
 *
 * @param {string} dir The run root
 * @returns {ReturnType<typeof runPaths>} The run's folders
 */
export function createRunFolders(dir) {
  const paths = runPaths(dir);
  for (const folder of [paths.home, paths.logs, paths.evidence]) {
    mkdirSync(folder, { recursive: true });
  }
  return paths;
}

/**
 * @typedef {Omit<RunState, "browser" | "accounts"> & { browser?: string | ServerRecord, accounts: Record<string, Omit<Account, "password"> & { password?: string }>, stoppedAt?: string }} StoredRunState The state as a file may hold it. A run saved by an earlier release holds the browser's folder in `browser` until the browser starts, and `down` leaves an account without its `password` and records when it stopped in `stoppedAt`.
 */

const isStrings = recordOf(isString);

const PROCESS_FIELDS = {
  name: isString,
  pid: isNumber,
  command: isString,
  cwd: isString,
  log: isString,
  startedAt: isString,
};

const START_TIME = { startTime: nullable(isNumber) };

/** Whether a value names a backend mode. */
export const isBackendMode = oneOf(["production", "dev", "watch"]);

const isProcessRecord = objectOf(PROCESS_FIELDS, {
  port: isNumber,
  mode: isBackendMode,
  ...START_TIME,
});

const isServerRecord = objectOf(
  { ...PROCESS_FIELDS, port: isNumber },
  START_TIME,
);

const isBackendRecord = objectOf(
  { ...PROCESS_FIELDS, port: isNumber, database: isString },
  { ...START_TIME, mode: isBackendMode },
);

const isAccount = objectOf(
  { email: isString },
  { password: isString, userId: nullable(isString) },
);

/** @type {import("./json.mjs").Guard<StoredRunState>} The state as `run.json` holds it. Keys it does not check are kept, so saving a loaded run writes them back. */
const isStoredRun = objectOf(
  {
    dir: isString,
    root: isString,
    home: isString,
    logs: isString,
    mongo: isString,
    evidence: isString,
    cache: isString,
    id: isString,
    createdAt: isString,
    environment: isString,
    playground: isString,
    moduleRoot: isString,
    repo: nullable(isString),
    headSha: nullable(isString),
    baseRef: isString,
    apiPort: isNumber,
    webPort: isNumber,
    smtpPort: isNumber,
    mail: isString,
    apiUrl: isString,
    webUrl: isString,
    databasePrefix: isString,
    database: isString,
    mongoUrl: isString,
    ownsMongo: isBoolean,
    secrets: isStrings,
    adminPassword: isString,
    extraEnv: isStrings,
    processes: arrayOf(isProcessRecord),
    accounts: recordOf(isAccount),
    tokens: isStrings,
    ready: isBoolean,
  },
  {
    browser: either(isString, isServerRecord),
    namespaces: objectOf({}, { pid: isString, time: isString }),
    noStandby: isBoolean,
    frontendMode: oneOf(["build", "dev", "none"]),
    backendMode: isBackendMode,
    buildRoots: arrayOf(isString),
    error: isString,
    renderer: isString,
    runPlayground: isString,
    baseRoot: isString,
    resetCount: isNumber,
    journeyCount: isNumber,
    frontendBuild: objectOf(
      { key: nullable(isString), cached: isBoolean },
      { reason: isString },
    ),
    bakedEnv: isStrings,
  },
);

/**
 * Reads the state `up` recorded for a run, from any PID or time namespace.
 * A folder an earlier release stored in `browser` is dropped, since nothing
 * creates or reads that folder. An account that `down` left without its
 * `password` reads with an empty one. Only a command that never reads,
 * starts, signals or forgets a process the run recorded opens its run here:
 * `mail`, `timings`, `api` and `onboard`. Every other command
 * opens it with {@link loadRun}.
 *
 * @param {string} dir The run root, as `up` printed it
 * @returns {RunState} The run state
 * @throws When the folder holds no run.json
 */
export function readRun(dir) {
  const file = join(resolve(dir), RUN_FILE);
  const text = readReplacedFile(file);
  if (text === undefined) {
    throw new Error(
      `No run at ${dir}: run.json is missing. Start one with startRun.`,
    );
  }
  /** @type {unknown} */
  const parsed = JSON.parse(text);
  const stored = decode(isStoredRun, parsed, file, "a run state");
  const { browser, accounts, ...rest } = stored;
  const run = {
    ...rest,
    accounts: Object.fromEntries(
      Object.entries(accounts).map(([name, account]) => [
        name,
        { ...account, password: account.password ?? "" },
      ]),
    ),
  };
  return browser === undefined || isString(browser) ? run : { ...run, browser };
}

/**
 * Reads the state `up` recorded for a run, as {@link readRun} does, for
 * every command that {@link readRun} does not name. Run outside the PID or
 * time namespace `up` ran in, it refuses before the command reads a process
 * or changes anything.
 *
 * @param {string} dir The run root, as `up` printed it
 * @returns {RunState} The run state
 * @throws When the folder holds no run.json
 * @throws When the run was started in another PID or time namespace
 */
export function loadRun(dir) {
  const run = readRun(dir);
  assertSameNamespaces(run.namespaces);
  return run;
}

/**
 * Writes the run state, readable by its owner only since it holds the run's
 * secrets and the admin password. It replaces run.json in one rename, so a
 * service that loads the run while it is saved reads the old state or the new
 * one, never a truncated file.
 *
 * @param {StoredRunState} state The run state
 */
export function saveRun(state) {
  const file = join(state.dir, RUN_FILE);
  writeFileSync(`${file}.next`, `${JSON.stringify(state, null, 2)}\n`, {
    mode: 0o600,
  });
  replaceFile(`${file}.next`, file);
}

/**
 * Renames `from` over `to`. Windows refuses with EPERM to replace a file
 * another process holds open, as a service loading the run does for a
 * moment, so there the rename is tried again until that read is done.
 *
 * @param {string} from The new file
 * @param {string} to The file it replaces
 * @throws When the rename fails for another reason, or Windows still refuses it after {@link REPLACE_RETRY_MS}
 */
function replaceFile(from, to) {
  const deadline = Date.now() + REPLACE_RETRY_MS;
  for (;;) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      if (!isHeldOpen(error) || Date.now() >= deadline) throw error;
      Atomics.wait(REPLACE_PAUSE, 0, 0, REPLACE_POLL_MS);
    }
  }
}

/**
 * Reads `file`, which {@link replaceFile} may be replacing. Windows answers
 * ENOENT or EPERM for a file that a rename replaces at that moment, so there
 * the read is tried again while the `.next` file the rename moves is still
 * there.
 *
 * @param {string} file The file
 * @returns {string | undefined} Its text, or undefined when there is no such file
 * @throws When the read fails for another reason, or the file is still being replaced after {@link REPLACE_RETRY_MS}
 */
function readReplacedFile(file) {
  const deadline = Date.now() + REPLACE_RETRY_MS;
  for (;;) {
    try {
      return readFileSync(file, "utf8");
    } catch (error) {
      if (isBeingReplaced(error, file) && Date.now() < deadline) {
        Atomics.wait(REPLACE_PAUSE, 0, 0, REPLACE_POLL_MS);
      } else if (isMissing(error)) {
        return undefined;
      } else {
        throw error;
      }
    }
  }
}

/**
 * @param {unknown} error
 * @param {string} file
 * @returns {boolean}
 */
function isBeingReplaced(error, file) {
  return (
    platform() === "win32" &&
    error instanceof Error &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "EPERM") &&
    existsSync(`${file}.next`)
  );
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isHeldOpen(error) {
  return (
    platform() === "win32" &&
    error instanceof Error &&
    "code" in error &&
    error.code === "EPERM"
  );
}

/**
 * The folder that holds one file per backend the run started.
 *
 * @param {string} dir The run root
 * @returns {string} The folder
 */
export function backendsFolder(dir) {
  return join(dir, "backends");
}

/**
 * Records a backend the run started in a file of its own,
 * `backends/<pid>.json`. No other write of the run replaces that file, so
 * `down` finds the backend even after a command saved a run.json it had
 * loaded before the backend started.
 *
 * @param {string} dir The run root
 * @param {BackendRecord} backend The backend
 */
export function recordBackend(dir, backend) {
  const folder = backendsFolder(dir);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${backend.pid}.json`);
  writeFileSync(`${file}.next`, `${JSON.stringify(backend)}\n`);
  renameSync(`${file}.next`, file);
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isMissing(error) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * @param {string} folder
 * @returns {string[]}
 */
function namesIn(folder) {
  try {
    return readdirSync(folder);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** @type {Set<string>} The records already named on stderr, so a command names each once. */
const reported = new Set();

/**
 * @param {string} file
 * @returns {BackendRecord[]}
 */
function readBackend(file) {
  try {
    /** @type {unknown} */
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return [decode(isBackendRecord, parsed, file, "a backend record")];
  } catch (error) {
    if (!isMissing(error) && !reported.has(file)) {
      reported.add(file);
      process.stderr.write(
        `dms-e2e: skipped ${file}, which holds no backend record: ${describeFailure(error)}\n`,
      );
    }
    return [];
  }
}

/**
 * Every backend the run recorded, whether or not it still runs. A record
 * removed while the folder is read is gone. A file that holds no backend
 * record, such as a truncated one, is skipped and named on stderr, so it
 * stops no command.
 *
 * @param {string} dir The run root
 * @returns {BackendRecord[]} The backends
 */
export function recordedBackends(dir) {
  const folder = backendsFolder(dir);
  return namesIn(folder)
    .filter((name) => name.endsWith(".json"))
    .flatMap((name) => readBackend(join(folder, name)));
}

/**
 * Removes the record of a backend that no longer runs.
 *
 * @param {string} dir The run root
 * @param {number} pid Its process id
 */
export function forgetBackend(dir, pid) {
  rmSync(join(backendsFolder(dir), `${pid}.json`), { force: true });
}
