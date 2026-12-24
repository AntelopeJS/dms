import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { startTimeOf } from "./identity.mjs";
import { decode, isNumber, objectOf } from "./json.mjs";
import { killRecorded, restartablePort } from "./processes.mjs";
import { reservedPorts } from "./reserved-ports.mjs";
import { waitForBackend, waitForDashboard } from "./waits.mjs";

const SERVE = `require("node:http").createServer((_, res) => res.end(JSON.stringify({ provisioned: true }))).listen(Number(process.argv[1]), "127.0.0.1")`;

const DEFAULT_TENANT = "/api/system-state/default-tenant";

/** A backend whose default tenant is provisioned once a POST says so, and which reports how often it was asked before. */
const PROVISIONING = `
let asked = 0;
let provisioned = false;
require("node:http").createServer((req, res) => {
  if (req.method === "POST") provisioned = true;
  else if (req.url === "${DEFAULT_TENANT}") asked += 1;
  res.end(JSON.stringify({ provisioned, asked }));
}).listen(Number(process.argv[1]), "127.0.0.1")`;

/** A backend of a version without the default tenant's route. */
const WITHOUT_ROUTE = `
require("node:http").createServer((req, res) => {
  res.statusCode = req.url === "${DEFAULT_TENANT}" ? 404 : 200;
  res.end("Not Found");
}).listen(Number(process.argv[1]), "127.0.0.1")`;

const ASKED_TIMEOUT_MS = 10_000;

const isAsked = objectOf({ asked: isNumber });

/**
 * Waits until the {@link PROVISIONING} backend on `port` was asked twice
 * whether its default tenant is provisioned.
 *
 * @param {number} port The port
 * @returns {Promise<void>}
 * @throws When it was not within {@link ASKED_TIMEOUT_MS}
 */
async function askedTwice(port) {
  const deadline = Date.now() + ASKED_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const url = `http://127.0.0.1:${port}/asked`;
    const answer = await fetch(url).catch(() => null);
    /** @type {unknown} */
    const body = await answer?.json();
    if (answer && decode(isAsked, body, url, "a count").asked >= 2) return;
    await sleep(20);
  }
  throw new Error(`nobody asked the backend on ${port} twice`);
}

/**
 * Starts `node -e code port` in a process group of its own and returns its
 * record on `port`.
 *
 * @param {string} name The record's name
 * @param {string} code The script
 * @param {number} port The port
 * @returns {import("./run-state.mjs").ServerRecord}
 */
function started(name, code, port) {
  const child = spawn(process.execPath, ["-e", code, String(port)], {
    detached: true,
    stdio: "ignore",
  });
  const pid = child.pid;
  if (pid === undefined) throw new Error(`${name} did not start`);
  return {
    name,
    pid,
    startTime: startTimeOf(pid),
    port,
    command: "node",
    cwd: process.cwd(),
    log: `${name}.log`,
    startedAt: new Date().toISOString(),
  };
}

/**
 * Serves 200 on every path of `port` from this process, a stranger to any
 * process the test starts.
 *
 * @param {import("node:test").TestContext} t The test, which closes it
 * @param {number} port The port
 * @returns {Promise<void>}
 */
async function stranger(t, port) {
  const server = createServer((_, res) => res.end("ok"));
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
}

const UNTOLD =
  !existsSync("/proc/net/tcp") &&
  "/proc does not tell who listens on a port here";

/** @param {number} port */
function dashboardOn(port) {
  return { webPort: port, webUrl: `http://127.0.0.1:${port}` };
}

await test(
  "a backend whose port another run's server answers on fails its wait instead of serving that run (catches a readiness probe that accepts any 200 on the port)",
  { skip: UNTOLD },
  async (t) => {
    const port = await restartablePort(reservedPorts({}));
    await stranger(t, port);
    const backend = started("backend", "setTimeout(() => {}, 2000)", port);

    await assert.rejects(waitForBackend(backend), /does not listen on/);
  },
);

await test(
  "a dashboard whose port another run's server answers on fails its wait instead of serving that run (catches a readiness probe that accepts any 200 on the port)",
  { skip: UNTOLD },
  async (t) => {
    const port = await restartablePort(reservedPorts({}));
    await stranger(t, port);
    const frontend = started("frontend", "setTimeout(() => {}, 2000)", port);

    await assert.rejects(
      waitForDashboard(dashboardOn(port), frontend),
      /does not listen on/,
    );
  },
);

await test("a server that a started process runs in a child of its own passes both waits (catches a check that wants the recorded process itself to listen, as `ajs` starts the server below it)", async (t) => {
  const port = await restartablePort(reservedPorts({}));
  const parent = `const c = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(SERVE)}, process.argv[1]], { stdio: "ignore" }); setInterval(() => {}, 1000)`;
  const record = started("backend", parent, port);
  t.after(() => killRecorded([record]));

  await assert.doesNotReject(waitForBackend(record));
  await assert.doesNotReject(waitForDashboard(dashboardOn(port), record));
});

await test(
  "a backend that finds its port held when it starts and listens on another one fails its wait at once (catches a wait that polls the given port for 180 s)",
  { timeout: 20_000, skip: UNTOLD },
  async (t) => {
    const port = await restartablePort(reservedPorts({}));
    await stranger(t, port);
    const folder = mkdtempSync(join(tmpdir(), "dms-e2e-own-port-"));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const log = join(folder, "backend.log");
    const fallBack = `const { appendFileSync } = require("node:fs"); const s = require("node:http").createServer((_, res) => res.end("ok")).listen(0, "127.0.0.1", () => appendFileSync(${JSON.stringify(log)}, "Port " + process.argv[1] + " in use, listening on http://127.0.0.1:" + s.address().port + " instead.\\n"))`;
    const backend = { ...started("backend", fallBack, port), log };
    t.after(() => killRecorded([backend]));

    await assert.rejects(
      waitForBackend(backend),
      new RegExp(
        `backend found port ${port} in use when it started and listens on another one; see .*backend\\.log`,
        "u",
      ),
    );
  },
);

await test("a backend whose log names another port's fallback passes its wait (catches a fallback check that ignores which port fell back)", async (t) => {
  const port = await restartablePort(reservedPorts({}));
  const folder = mkdtempSync(join(tmpdir(), "dms-e2e-own-port-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const log = join(folder, "backend.log");
  writeFileSync(
    log,
    `Port ${port + 1} in use, listening on http://127.0.0.1:${port + 2} instead.\n`,
  );
  const record = { ...started("backend", SERVE, port), log };
  t.after(() => killRecorded([record]));

  await assert.doesNotReject(waitForBackend(record));
});

await test("a backend that answers 200 stays unready until its default tenant is provisioned (catches a wait that returns at the first 200 or after one unprovisioned poll)", async (t) => {
  const port = await restartablePort(reservedPorts({}));
  const record = started("backend", PROVISIONING, port);
  t.after(() => killRecorded([record]));
  let done = false;

  const wait = waitForBackend(record).then(() => {
    done = true;
  });
  await Promise.race([askedTwice(port), wait]);
  assert.equal(done, false);
  await fetch(`http://127.0.0.1:${port}/`, { method: "POST" });
  await wait;
});

await test("a backend of a version that does not tell whether its default tenant is provisioned is ready once it answers (catches a wait that never ends on the base version's backend)", async (t) => {
  const port = await restartablePort(reservedPorts({}));
  const record = started("backend", WITHOUT_ROUTE, port);
  t.after(() => killRecorded([record]));

  await assert.doesNotReject(waitForBackend(record));
});

await test("a backend that exits while its default tenant is provisioning fails its wait (catches a tenant poll that ignores the process)", async () => {
  const port = await restartablePort(reservedPorts({}));
  const record = started("backend", PROVISIONING, port);
  const rejected = assert.rejects(
    waitForBackend(record),
    /the process exited first/,
  );
  await askedTwice(port);
  await killRecorded([record]);

  await rejected;
});
