import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import playwright from "@playwright/test/package.json" with { type: "json" };

const READY_TIMEOUT_MS = 180_000;
const POLL_MS = 500;
const SERVER_PORT = 3000;
const image = `mcr.microsoft.com/playwright:v${playwright.version}-noble`;
const container = `dms-reference-${process.pid}`;

/**
 * Runs docker to its end.
 *
 * @param {string[]} args The docker arguments
 * @returns {import("node:child_process").SpawnSyncReturns<string>} The result, its output decoded
 */
function docker(args) {
  return spawnSync("docker", args, { encoding: "utf8" });
}

/**
 * Stops the process with a failure message.
 *
 * @param {string} message What went wrong
 * @returns {never}
 */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Builds the design compiler, whose `dist` the spec imports to find the presets it draws when it loads. */
function buildDesign() {
  const built = spawnSync(
    "pnpm",
    ["--filter", "@antelopejs/dms-design", "build"],
    { encoding: "utf8" },
  );
  if (built.status !== 0)
    fail(
      `building @antelopejs/dms-design failed:\n${built.stdout}${built.stderr}`,
    );
}

/** Pulls the image unless the machine has it. */
function ensureImage() {
  if (docker(["image", "inspect", image]).status === 0) return;
  const pulled = docker(["pull", "--quiet", image]);
  if (pulled.status !== 0)
    fail(`docker pull ${image} failed:\n${pulled.stderr}`);
}

/** Starts the Playwright server in a container, published on a port of this machine's loopback that Docker picks. */
function startServer() {
  const started = docker([
    "run",
    "--rm",
    "--detach",
    "--init",
    "--ipc=host",
    "--user=pwuser",
    "--workdir=/home/pwuser",
    `--name=${container}`,
    `--publish=127.0.0.1::${SERVER_PORT}`,
    image,
    "/bin/sh",
    "-c",
    `npx -y playwright@${playwright.version} run-server --port ${SERVER_PORT} --host 0.0.0.0`,
  ]);
  if (started.status !== 0) fail(`docker run failed:\n${started.stderr}`);
}

/**
 * @param {number} ms The time to wait
 * @returns {Promise<void>} Resolves after it
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @returns {string} What the container has logged so far */
function containerLogs() {
  const logs = docker(["logs", container]);
  return `${logs.stdout}${logs.stderr}`;
}

/**
 * Waits until the server in the container listens, which follows the download
 * of `playwright` that its command starts with.
 */
async function waitForServer() {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (/Listening on ws:/.test(containerLogs())) return;
    const running = docker([
      "inspect",
      "--format={{.State.Running}}",
      container,
    ]);
    if (running.stdout.trim() !== "true")
      fail(`the browser container stopped:\n${containerLogs()}`);
    await sleep(POLL_MS);
  }
  fail(`the browser container did not listen in time:\n${containerLogs()}`);
}

/** @returns {string} The WebSocket address the server listens on, from this machine */
function serverAddress() {
  const published = docker(["port", container, `${SERVER_PORT}/tcp`]);
  const host = published.stdout.match(/^127\.0\.0\.1:\d+/m);
  if (!host) fail(`no published port for ${container}:\n${published.stderr}`);
  return `ws://${host[0]}/`;
}

/**
 * Runs `playwright test` on the reference config against the browser address.
 *
 * @param {string} address The WebSocket address of the browser
 * @param {string[]} args What to pass to `playwright test`
 * @returns {Promise<number>} Its exit code
 */
function playwrightTest(address, args) {
  const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
  return new Promise((resolve) => {
    spawn(
      process.execPath,
      [cli, "test", "-c", "e2e/playwright.reference.config.ts", ...args],
      {
        stdio: "inherit",
        env: { ...process.env, DMS_REFERENCE_BROWSER: address },
      },
    ).on("close", (code) => resolve(code ?? 1));
  });
}

function removeContainer() {
  docker(["rm", "--force", container]);
}

/**
 * Runs the reference check against a pinned browser: the Playwright image of
 * the installed `@playwright/test` serves Chromium over a WebSocket, so the
 * pixels of every baseline come from the same fonts and rasterizer on a
 * developer's machine and on CI. The container is removed however the run
 * ends. The design compiler is built first, since the spec reads its presets.
 * The arguments go to `playwright test`, such as `--update-snapshots`.
 *
 * @param {string[]} argv The command line's arguments
 * @returns {Promise<number>} The exit code of the check
 */
async function main(argv) {
  const args = argv.filter((arg, at) => at > 0 || arg !== "--");
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => process.exit(1));
  }
  buildDesign();
  ensureImage();
  process.on("exit", removeContainer);
  startServer();
  await waitForServer();
  return playwrightTest(serverAddress(), args);
}

process.exit(await main(process.argv.slice(2)));
