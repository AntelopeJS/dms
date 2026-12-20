import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DESIGN_PRESETS } from "@antelopejs/dms-design";

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = dirname(dirname(SCRIPT));
const PLAYGROUND = join(ROOT, "packages/dms/playground");
/** The fixed place of the live run's PID and boot log, one live run per checkout. */
const FOLDER = join(ROOT, ".proof");
const PID_FILE = join(FOLDER, "serve.pid");
const LOG_FILE = join(FOLDER, "serve.log");
/** The builds the run starts from: the kit runs no `prepare` command. */
const BUILT = ["packages/dms/dist/index.js", "packages/dms/playground/dist"];
const READY = "proof: ready ";
const POLL_MS = 500;
const STOP_TIMEOUT_MS = 120_000;
/** The longest a timer may wait, which keeps the boot process alive until a signal stops it. */
const FOREVER_MS = 2 ** 31 - 1;

/**
 * Stops the process with a failure message.
 *
 * @param {string} message What went wrong
 * @returns {never}
 */
function fail(message) {
  console.error(`proof: ${message}`);
  process.exit(1);
}

/**
 * @param {number} ms The time to wait
 * @returns {Promise<void>} Resolves after it
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {string[]} args The command's arguments
 * @returns {{ port: number, design: string | undefined }} The dashboard's port and the design system the seeded mockup is drawn with
 */
function serveOptions(args) {
  const { values } = parseArgs({
    args,
    options: { port: { type: "string" }, design: { type: "string" } },
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65_535)
    fail(`--port takes a port number, got ${values.port}`);
  return { port, design: values.design };
}

/**
 * @param {number} pid A process id
 * @returns {boolean} Whether that process is this script's boot command
 */
function isBoot(pid) {
  const ps = spawnSync("ps", ["-o", "command=", "-p", String(pid)], {
    encoding: "utf8",
  });
  return ps.stdout.includes(`${SCRIPT} boot`);
}

/** @returns {number | undefined} The PID the PID file records, while it still runs the boot command */
function livePid() {
  if (!existsSync(PID_FILE)) return undefined;
  const pid = Number(readFileSync(PID_FILE, "utf8"));
  return Number.isInteger(pid) && isBoot(pid) ? pid : undefined;
}

/**
 * @param {number} port The port
 * @returns {Promise<void>} Resolves when no process listens on it, else fails
 */
function assertFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => fail(`port ${port} is taken`));
    server.listen(port, () => server.close(() => resolve()));
  });
}

/**
 * Copies the boot log to stdout as it grows, until it holds the ready line
 * or the boot process ends.
 *
 * @param {import("node:child_process").ChildProcess} child The boot process
 * @returns {Promise<void>} Resolves once the log holds the ready line, else fails
 */
async function follow(child) {
  /** @type {string | number | null} */
  let ended = null;
  child.on("exit", (code, signal) => {
    ended = signal ?? code;
  });
  let offset = 0;
  let text = "";
  for (;;) {
    const done = ended;
    const chunk = readFileSync(LOG_FILE).subarray(offset);
    offset += chunk.length;
    process.stdout.write(chunk);
    text += chunk.toString("utf8");
    if (text.split("\n").some((line) => line.startsWith(READY))) return;
    if (done !== null) {
      rmSync(PID_FILE, { force: true });
      fail(
        `the run ended (${String(done)}) before it answered; its log is ${LOG_FILE}`,
      );
    }
    await sleep(POLL_MS);
  }
}

/**
 * Boots the seeded playground in a process of its own that outlives this
 * one, records its PID, copies its boot log to stdout and prints the URL
 * once it answers.
 *
 * @param {string[]} args `--port <n> [--design <name>]`
 */
async function serve(args) {
  const { port, design } = serveOptions(args);
  const missing = BUILT.filter((path) => !existsSync(join(ROOT, path)));
  if (missing.length > 0)
    fail(
      `${missing.join(" and ")} missing: run pnpm --dir packages/dms build, then pnpm --dir packages/dms/playground build`,
    );
  if (
    design !== undefined &&
    design !== "default" &&
    !DESIGN_PRESETS.some((preset) => preset === design) &&
    !existsSync(join(PLAYGROUND, "design-systems", design))
  )
    fail(
      `--design takes default, ${DESIGN_PRESETS.join(", ")} or a folder of the playground's design-systems/, got ${design}`,
    );
  const running = livePid();
  if (running !== undefined)
    fail(`a run already serves as pid ${running}: pnpm run proof:stop`);
  await assertFree(port);
  mkdirSync(FOLDER, { recursive: true });
  const log = openSync(LOG_FILE, "w");
  const child = spawn(process.execPath, [SCRIPT, "boot", ...args], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, DMS_E2E_NO_STANDBY: "1" },
  });
  writeFileSync(PID_FILE, `${child.pid}\n`);
  console.log(
    `proof: booting pid ${child.pid}, log ${LOG_FILE}; a first boot builds the dashboard and takes minutes`,
  );
  await follow(child);
  child.unref();
  process.exit(0);
}

/**
 * The detached boot process: starts a run of the playground on the port,
 * moves it onto a database served by `ajs project dev` so the builder and
 * the studio answer, onboards the administrator, draws the seeded Kora
 * mockup with `--design`, prints the ready line, and keeps the run until a
 * SIGTERM, which the kit answers by stopping it.
 *
 * @param {string[]} args `--port <n> [--design <name>]`
 */
async function boot(args) {
  const { port, design } = serveOptions(args);
  const { freshDatabase, onboard, startRun } =
    await import("@antelopejs/dms/e2e/run");
  const { run, stop } = await startRun({ prepare: false, port });
  try {
    await freshDatabase(run, "proof", { backend: "dev", standby: false });
    const admin = await onboard(run, {});
    if (admin.login?.status !== 200)
      throw new Error(`onboarding failed: ${JSON.stringify(admin.register)}`);
    let url = run.webUrl;
    if (design !== undefined) {
      const { KORA_PAGE, schemesOf, writeKoraMockup } =
        await import("./reference/helpers/kora-mockup.ts");
      const mockup = `kora-${design}`;
      writeKoraMockup(
        run.runPlayground ?? run.playground,
        mockup,
        design,
        schemesOf(design)[0],
      );
      url = `${run.webUrl}/studio/${mockup}?page=${KORA_PAGE}&data=sample`;
    }
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
    console.log(`proof: run folder ${run.dir}, its process logs in ${run.logs}`);
    console.log(
      `proof: sign in as ${run.accounts.admin.email} with ${run.accounts.admin.password}`,
    );
    console.log(`${READY}${url}`);
  } catch (error) {
    await stop();
    throw error;
  }
  setInterval(() => {}, FOREVER_MS);
}

/** Stops the live run by the PID the serve command recorded, and waits until it ended. */
async function stopRun() {
  const pid = livePid();
  if (pid === undefined) {
    rmSync(PID_FILE, { force: true });
    console.log("proof: no run serves");
    return;
  }
  process.kill(pid, "SIGTERM");
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  while (isBoot(pid)) {
    if (Date.now() > deadline)
      fail(`pid ${pid} still runs; its log is ${LOG_FILE}`);
    await sleep(POLL_MS);
  }
  rmSync(PID_FILE, { force: true });
  console.log(`proof: stopped pid ${pid}`);
}

const [command, ...rest] = process.argv.slice(2);
const args = rest.filter((arg, at) => at > 0 || arg !== "--");
if (command === "serve") await serve(args);
else if (command === "boot") await boot(args);
else if (command === "stop") await stopRun();
else fail(`unknown command ${command}: serve, boot or stop`);
