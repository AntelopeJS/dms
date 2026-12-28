import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { recordedProcesses } from "./helpers/recorded-processes.mjs";
import { isSameProcess, startTimeOf } from "./identity.mjs";
import { descendantsOf, restartablePort, stopRecorded } from "./processes.mjs";
import { reservedPorts } from "./reserved-ports.mjs";
import { apiRequest, onboard, startRun } from "./run.mjs";
import globalSetup, { currentRun } from "./global-setup.mjs";
import { journeySuffix, loadRun, recordedBackends } from "./run-state.mjs";
import { freshDatabase } from "./backend.mjs";
import { down } from "./down.mjs";
import { readTimings } from "./timing.mjs";
import { declareSuite } from "./suite.mjs";

/**
 * Every process a run recorded, its backends included, once each.
 *
 * @param {string} dir The run folder
 * @returns {import("./run-state.mjs").ProcessRecord[]}
 */
function processesOf(dir) {
  return [
    ...new Map(
      [...loadRun(dir).processes, ...recordedBackends(dir)].map((entry) => [
        entry.pid,
        entry,
      ]),
    ).values(),
  ];
}

/**
 * When the start of a run began and ended, from its timings.
 *
 * @param {string} evidence The run's evidence folder
 * @returns {{ start: number, end: number }} Its `up` phase, in milliseconds since the epoch
 */
function upOf(evidence) {
  const up = readTimings(evidence).find((entry) => entry.phase === "up");
  assert.ok(up, `${evidence} recorded no up phase`);
  const start = Date.parse(up.startedAt);
  return { start, end: start + up.ms };
}

await test("a node:test file starts the checkout's playground with its dashboard on the port it asks for, calls its backend anonymously and as the onboarded administrator, and leaves no process once it stops (catches a port option the dashboard ignores, or a stop that leaves the backend, the mail sink or mongod running)", async (t) => {
  const port = await restartablePort(reservedPorts({}));
  const { run, stop } = await startRun({ prepare: false, port });
  t.after(async () => {
    await down(loadRun(run.dir));
  });
  assert.equal(run.webUrl, `http://127.0.0.1:${port}`);
  assert.equal((await fetch(`${run.webUrl}/dms-preview`)).status, 200);

  const before = await apiRequest(run, {
    method: "GET",
    path: "/api/onboarding/informations",
    as: "anon",
  });
  assert.equal(before.status, 200, JSON.stringify(before.body));
  assert.deepEqual(before.body, { has_onboarded: false });

  const admin = await onboard(run, {});
  assert.equal(admin.register.status, 200, JSON.stringify(admin.register));
  assert.equal(admin.login?.status, 200, JSON.stringify(admin.login));
  const after = await apiRequest(run, {
    method: "GET",
    path: "/api/onboarding/informations",
    as: "admin",
  });
  assert.deepEqual(after.body, { has_onboarded: true });

  const started = processesOf(run.dir);
  assert.ok(
    started.some((entry) => entry.name === "backend"),
    "the run recorded its backend",
  );
  await stop();
  assert.deepEqual(
    started.filter(isSameProcess).map((entry) => `${entry.name} ${entry.pid}`),
    [],
  );
});

await test("a run that asks for no dashboard builds and starts none, and its first fresh database is served by the standby that booted while the run started (catches a run that builds a dashboard no test opens, or a first journey that waits for a backend to boot from nothing)", async (t) => {
  const { run } = await startRun({ prepare: false, frontend: "none" });
  t.after(async () => {
    await down(loadRun(run.dir));
  });
  assert.deepEqual(
    processesOf(run.dir).filter((entry) => entry.name === "frontend"),
    [],
  );
  assert.deepEqual(
    readTimings(run.evidence).filter((entry) =>
      entry.phase.startsWith("frontend"),
    ),
    [],
  );
  const database = `${run.databasePrefix}_${journeySuffix(1)}`;
  const standby = recordedBackends(run.dir).find(
    (backend) => backend.database === database,
  );
  assert.ok(standby, `the run started no backend on ${database}`);

  const state = loadRun(run.dir);
  await freshDatabase(state, journeySuffix(1));
  const backend = state.processes.find((entry) => entry.name === "backend");
  assert.equal(backend?.pid, standby.pid);
});

await test("a SIGINT to a process that started a run stops the run and ends the process by the signal (catches a run whose detached backend, mail sink and mongod outlive an interrupted node:test)", async () => {
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { startRun } from ${JSON.stringify(import.meta.resolve("./run.mjs"))};
const { run } = await startRun({ prepare: false });
process.stdout.write(run.dir + "\\n");
setInterval(() => {}, 1000);`,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const exited = new Promise((resolve) =>
    child.once("exit", (_code, signal) => resolve(signal)),
  );
  /** @type {string} */
  const dir = await new Promise((resolve, reject) => {
    child.once("exit", () => reject(new Error("the run did not start")));
    child.stdout.once("data", (chunk) => resolve(String(chunk).trim()));
  });
  const started = loadRun(dir).processes;
  child.kill("SIGINT");
  assert.equal(await exited, "SIGINT");
  assert.deepEqual(
    started.filter(isSameProcess).map((entry) => `${entry.name} ${entry.pid}`),
    [],
  );
});

await test("a SIGTERM to a process whose run still boots leaves none of the processes the boot started (catches a stop that knows only the runs that are ready, and a boot that starts one more process after the stop)", async (t) => {
  const runs = mkdtempSync(join(tmpdir(), "dms-e2e-boot-stop-"));
  t.after(() => rmSync(runs, { recursive: true, force: true }));
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { startRun } from ${JSON.stringify(import.meta.resolve("./run.mjs"))};
await startRun({ prepare: false, frontend: "none" });`,
    ],
    { env: { ...process.env, DMS_E2E_RUNS: runs }, stdio: "ignore" },
  );
  const { pid } = child;
  assert.ok(pid);
  const exited = new Promise((resolve) =>
    child.once("exit", (code, signal) => resolve(signal ?? code)),
  );
  while (!recordedProcesses(runs).some(({ name }) => name === "mail"))
    await sleep(20);
  const started = descendantsOf([pid]).map((descendant) => ({
    pid: descendant,
    startTime: startTimeOf(descendant),
  }));
  assert.ok(started.length > 0, "the boot started processes");
  child.kill("SIGTERM");
  assert.equal(await exited, "SIGTERM");
  const left = [...started, ...recordedProcesses(runs)].filter(isSameProcess);
  await stopRecorded(left);
  assert.deepEqual(left, []);
});

await test("the global setup of a two-worker suite starts a run for each worker at the same time, apart from the other, and its teardown leaves no process of either (catches runs started one after the other, workers that share a run, a database, a mail sink or a dashboard, or a teardown that stops only the first run)", async (t) => {
  const saved = {
    DMS_E2E_SUITE: process.env.DMS_E2E_SUITE,
    DMS_E2E_PREBUILT: process.env.DMS_E2E_PREBUILT,
    DMS_E2E_RUN: process.env.DMS_E2E_RUN,
    DMS_E2E_LANES: process.env.DMS_E2E_LANES,
  };
  process.env.DMS_E2E_PREBUILT = "1";
  delete process.env.DMS_E2E_RUN;
  const suite = declareSuite({});
  const teardown = await globalSetup({ workers: 2, webServer: null });
  const runs = [currentRun(suite, 0), currentRun(suite, 1)];
  t.after(async () => {
    for (const run of runs) await down(loadRun(run.dir));
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const [first, second] = runs;
  for (const key of /** @type {const} */ ([
    "dir",
    "apiPort",
    "webPort",
    "smtpPort",
    "mongoUrl",
    "runPlayground",
  ])) {
    assert.notEqual(first[key], second[key], key);
  }
  assert.throws(() => currentRun(suite, 2), /worker 2 has no run/);
  const [firstUp, secondUp] = runs.map((run) => upOf(run.evidence));
  assert.ok(
    firstUp.start < secondUp.end && secondUp.start < firstUp.end,
    `the runs started one after the other: ${JSON.stringify([firstUp, secondUp])}`,
  );

  const admin = await onboard(first, {});
  assert.equal(admin.register.status, 200, JSON.stringify(admin.register));
  const other = await apiRequest(second, {
    method: "GET",
    path: "/api/onboarding/informations",
    as: "anon",
  });
  assert.deepEqual(other.body, { has_onboarded: false });

  const started = runs.flatMap((run) => processesOf(run.dir));
  assert.ok(teardown, "the global setup returned its teardown");
  await teardown();
  assert.deepEqual(
    started.filter(isSameProcess).map((entry) => `${entry.name} ${entry.pid}`),
    [],
  );
});
