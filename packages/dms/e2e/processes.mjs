import { spawn, spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import { createServer } from "node:net";
import { platform } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  assertOwnProc,
  assertSignalable,
  hasProc,
  isSameProcess,
  isSignalable,
  startedAs,
  startTimeOf,
  statOf,
} from "./identity.mjs";

const READY_POLL_MS = 100;
const KILL_POLL_MS = 10;
const STOP_GRACE_MS = 10_000;
const LISTEN_STATE = "0A";
const HEX = 16;
export const EPHEMERAL_RANGE_FILE = "/proc/sys/net/ipv4/ip_local_port_range";
const FIRST_UNPRIVILEGED_PORT = 1024;
const LAST_PORT = 65_535;
const RESTARTABLE_PORT_ATTEMPTS = 100;

/** The ports below the ephemeral range that `fetch` and Chromium refuse to connect to (the Fetch standard's bad ports): a server that listens on one never answers a readiness probe. */
export const BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666,
  6667, 6668, 6669, 6679, 6697, 10080,
]);

/**
 * @param {string | import("node:net").AddressInfo | null} address What a listening server reports
 * @returns {address is import("node:net").AddressInfo} True for the address of a TCP listener
 */
function isTcpAddress(address) {
  return typeof address === "object" && address !== null;
}

/** Every port {@link freePort} or {@link restartablePort} gave in this process, which neither gives again: runs that start at the same time each pick a port before any of them listens on it. */
const handedOut = new Set();

/**
 * @template {number} P
 * @param {P} port A port to give
 * @returns {P} The port, never to be given again in this process
 */
function handOut(port) {
  handedOut.add(port);
  return port;
}

/**
 * Asks the kernel for a free loopback port outside `exclude` that this
 * process has not given before.
 *
 * @param {Iterable<number>} exclude Skipped ports
 * @returns {Promise<number>} The port
 */
async function freePort(exclude) {
  const skip = new Set(exclude);
  for (let n = 0; n < RESTARTABLE_PORT_ATTEMPTS; n += 1) {
    const port = await kernelPort();
    if (!skip.has(port) && !handedOut.has(port)) return handOut(port);
  }
  throw new Error("no free port");
}

/** @returns {Promise<number>} */
function kernelPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!isTcpAddress(address)) {
        server.close(() =>
          reject(new Error("the probe server has no TCP port")),
        );
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

/**
 * @param {number} port A loopback port
 * @returns {Promise<boolean>} Whether a server can listen on it now
 */
function canListen(port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

/**
 * The kernel's ephemeral port range, the ports it gives an outgoing
 * connection or a `listen(0)`, or `null` where /proc does not tell it.
 *
 * @returns {{ low: number, high: number } | null} Its first and last port
 */
export function ephemeralRange() {
  if (!existsSync(EPHEMERAL_RANGE_FILE)) return null;
  const [low, high] = readFileSync(EPHEMERAL_RANGE_FILE, "utf8")
    .trim()
    .split(/\s+/)
    .map(Number);
  return { low, high };
}

/**
 * @typedef {number & { readonly restartable: true }} RestartablePort A loopback port outside the kernel's ephemeral range, or any port where /proc does not tell the range. A function that takes one refuses a port from {@link freePort}, which a restart can fail to listen on again.
 */

/**
 * @param {number} port A loopback port
 * @returns {port is RestartablePort} Whether it lies outside the kernel's ephemeral range, or the range is unknown
 */
export function isRestartablePort(port) {
  const range = ephemeralRange();
  return range === null || port < range.low || port > range.high;
}

/**
 * A free loopback port outside the ephemeral range, `exclude` and the
 * {@link BLOCKED_PORTS} that `fetch` refuses, which this process has not given
 * before, for a server that must listen on the same
 * port again after it restarts. No outgoing connection takes such a port as
 * its source port, so none can hold it in TIME_WAIT and make that listen
 * fail with `EADDRINUSE`, as a port from {@link freePort} can be held.
 *
 * @param {Iterable<number>} exclude Skipped ports, `reservedPorts(run)` of the run the server joins
 * @param {(count: number) => number} [draw] Where each candidate's index comes from, a random one below `count` by default
 * @returns {Promise<RestartablePort>} The port
 * @throws When none is free
 */
export async function restartablePort(exclude, draw = randomInt) {
  const excluded = new Set([...exclude, ...BLOCKED_PORTS]);
  const range = ephemeralRange();
  const below =
    range === null ? 0 : Math.max(range.low - FIRST_UNPRIVILEGED_PORT, 0);
  const above = range === null ? 0 : Math.max(LAST_PORT - range.high, 0);
  if (range === null || below + above === 0) return restartableFree(excluded);
  for (let attempt = 0; attempt < RESTARTABLE_PORT_ATTEMPTS; attempt += 1) {
    const index = draw(below + above);
    const port =
      index < below
        ? FIRST_UNPRIVILEGED_PORT + index
        : range.high + 1 + index - below;
    if (
      isRestartablePort(port) &&
      !excluded.has(port) &&
      (await canListen(port)) &&
      !handedOut.has(port)
    )
      return handOut(port);
  }
  throw new Error("no loopback port outside the ephemeral range is free");
}

/**
 * @param {Set<number>} excluded Ports to skip
 * @returns {Promise<RestartablePort>} A port from {@link freePort}, where /proc tells no range
 * @throws When the port lies in the range
 */
async function restartableFree(excluded) {
  const port = await freePort(excluded);
  if (isRestartablePort(port)) return port;
  throw new Error("no loopback port outside the ephemeral range is free");
}

/**
 * Starts a long-running program in its own process group, its output going
 * straight to `<logs>/<name>.log` so it survives the caller. The record
 * holds the kernel's start time of the process, which tells it apart from
 * a later process given the same pid.
 *
 * @param {{ name: string, program: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, logs: string }} spec What to start and where its log goes
 * @returns {{ name: string, pid: number, startTime: number | null, command: string, cwd: string, log: string, startedAt: string }} The process record
 * @throws When /proc is not this PID namespace's, before it starts anything
 */
export function startDetached(spec) {
  assertOwnProc();
  const log = join(spec.logs, `${spec.name}.log`);
  const output = openSync(log, "a");
  const child = spawn(spec.program, spec.args, {
    cwd: spec.cwd,
    env: spec.env,
    detached: true,
    stdio: ["ignore", output, output],
  });
  closeSync(output);
  child.unref();
  if (child.pid === undefined) {
    throw new Error(`Could not start ${spec.name}: ${spec.program}`);
  }
  return {
    name: spec.name,
    pid: child.pid,
    startTime: startTimeOf(child.pid),
    command: [spec.program, ...spec.args].join(" "),
    cwd: spec.cwd,
    log,
    startedAt: new Date().toISOString(),
  };
}

/** A program that ran to its end and exited with another code than 0. */
export class ExitError extends Error {
  /**
   * @param {string} message What exited, how, and where its log is
   * @param {number | null} exitCode Its exit code, or null when a signal ended it
   */
  constructor(message, exitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

/**
 * Runs a program to completion, its output appended to `<logs>/<name>.log`.
 *
 * @param {{ name: string, program: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, logs: string }} spec What to run
 * @returns {Promise<void>} Resolves on exit code 0
 * @throws {ExitError} When the program exits otherwise, naming its log
 */
export function runToEnd(spec) {
  const log = join(spec.logs, `${spec.name}.log`);
  const output = openSync(log, "a");
  return new Promise((resolve, reject) => {
    const child = spawn(spec.program, spec.args, {
      cwd: spec.cwd,
      env: spec.env,
      stdio: ["ignore", output, output],
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      closeSync(output);
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new ExitError(
          `${spec.name} exited with ${code ?? signal}; see ${log}`,
          code,
        ),
      );
    });
  });
}

function procEntries() {
  try {
    return readdirSync("/proc").filter((entry) => /^\d+$/.test(entry));
  } catch {
    return [];
  }
}

/** @typedef {Map<number, { parent: number, startTime: number }>} ProcessTable Each process /proc lists, with its parent and start time from one read of its stat */

/** @returns {ProcessTable} */
function processTable() {
  /** @type {ProcessTable} */
  const table = new Map();
  for (const pid of procEntries().map(Number)) {
    const stat = statOf(pid);
    if (stat) table.set(pid, stat);
  }
  return table;
}

/**
 * @param {number[]} roots
 * @param {ProcessTable} table
 * @returns {Set<number>} The roots and every process of `table` below one of them
 */
function familyOf(roots, table) {
  const found = new Set(roots);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [pid, { parent }] of table) {
      if (!found.has(pid) && found.has(parent)) {
        found.add(pid);
        grew = true;
      }
    }
  }
  return found;
}

/**
 * Every live descendant of `pids`, read from /proc. Empty where /proc is
 * missing. A child that left the process group is found here too.
 *
 * @param {number[]} pids The roots
 * @returns {number[]} The descendants, roots excluded
 */
export function descendantsOf(pids) {
  return [...familyOf(pids, processTable())].filter(
    (pid) => !pids.includes(pid),
  );
}

/** @param {number} port */
function listeningInodes(port) {
  const inodes = new Set();
  for (const table of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    if (!existsSync(table)) continue;
    for (const line of readFileSync(table, "utf8").split("\n").slice(1)) {
      const fields = line.trim().split(/\s+/);
      const local = fields[1]?.split(":")[1];
      if (
        local &&
        Number.parseInt(local, HEX) === port &&
        fields[3] === LISTEN_STATE
      ) {
        inodes.add(fields[9]);
      }
    }
  }
  return inodes;
}

/** @param {number} pid */
function socketInodes(pid) {
  try {
    return readdirSync(`/proc/${pid}/fd`).flatMap((fd) => {
      const link = readlinkSync(`/proc/${pid}/fd/${fd}`, { encoding: "utf8" });
      const match = /^socket:\[(\d+)\]$/.exec(link);
      return match ? [match[1]] : [];
    });
  } catch {
    return [];
  }
}

/**
 * The processes listening on a TCP port, read from /proc, or `null` where
 * /proc cannot tell.
 *
 * @param {number} port The port
 * @returns {number[] | null} The PIDs that hold a listening socket on it
 */
export function listenersOf(port) {
  if (!existsSync("/proc/net/tcp")) return null;
  const inodes = listeningInodes(port);
  return procEntries()
    .map(Number)
    .filter((pid) => socketInodes(pid).some((inode) => inodes.has(inode)));
}

/**
 * Signals the process group `pid` leads, or `pid` alone when it leads none.
 * Windows has neither groups nor signals, so there `taskkill /T /F` ends
 * `pid` and every process it started, which a group's SIGKILL reaches on
 * Linux, whatever `signal` asks.
 *
 * @param {number} pid
 * @param {NodeJS.Signals} signal
 */
function signalGroup(pid, signal) {
  assertSignalable(pid);
  if (platform() === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      stdio: "ignore",
    });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      return;
    }
  }
}

/** @typedef {{ pid: number, startTime?: number | null, startedAt?: string }} RecordedProcess A process a run recorded, as {@link isSameProcess} tells it apart */

/**
 * The recorded processes that still run as the run started them, and their
 * descendants, each with the start time that tells it apart from a later
 * process given its pid. Each process is found and identified by one read
 * of its stat, so a pid another process takes while the tree is read never
 * joins it with the newcomer's start time. Once the tree is read, a process
 * whose start time changed is left out with everything found below it, so
 * a child of a process that took a parent's pid during the walk never joins
 * it. A record whose pid another process holds now, or whose pid is not a
 * whole number above 1, is left out, so no descendant of 0 or 1 is ever
 * looked up.
 *
 * @param {RecordedProcess[]} records The recorded processes
 * @returns {{ pid: number, startTime: number | null }[]} One entry per process
 */
function ownProcesses(records) {
  const live = records.filter(isSameProcess);
  if (!hasProc()) {
    return [...new Set(live.map(({ pid }) => pid))].map((pid) => ({
      pid,
      startTime: null,
    }));
  }
  const table = processTable();
  const roots = live
    .filter((record) => {
      const stat = table.get(record.pid);
      return stat !== undefined && startedAs(record, stat.startTime);
    })
    .map(({ pid }) => pid);
  /** @type {ProcessTable} */
  const unchanged = new Map();
  for (const pid of familyOf(roots, table)) {
    const stat = table.get(pid);
    if (stat && startTimeOf(pid) === stat.startTime) unchanged.set(pid, stat);
  }
  const kept = roots.filter((pid) => unchanged.has(pid));
  return [...familyOf(kept, unchanged)].flatMap((pid) => {
    const stat = unchanged.get(pid);
    return stat ? [{ pid, startTime: stat.startTime }] : [];
  });
}

/**
 * Signals the group of `target` only while its pid still names that
 * process, checked by its start time right before the signal. A zombie
 * still has its start time, and its pid cannot be reused until it is
 * reaped, so a group whose leader exited unreaped still gets the signal.
 *
 * @param {{ pid: number, startTime: number | null }} target A process of {@link ownProcesses}
 * @param {NodeJS.Signals} signal The signal
 * @returns {boolean} True when the signal was sent
 */
function signalIfSame(target, signal) {
  const same =
    target.startTime === null
      ? isSameProcess(target)
      : startTimeOf(target.pid) === target.startTime;
  if (!same) return false;
  signalGroup(target.pid, signal);
  return true;
}

/**
 * @param {RecordedProcess[]} records
 * @returns {string[]} One line per record whose pid is not a whole number above 1
 */
function skippedRecords(records) {
  return records
    .filter((record) => !isSignalable(record.pid))
    .map(
      (record) => `skipped pid ${String(record.pid)}: not a process id above 1`,
    );
}

/**
 * Stops the processes a run recorded and every descendant: SIGTERM to each
 * process group, then SIGKILL to whatever outlives the grace period. Each is
 * signalled only while its pid still runs the process recorded, checked
 * right before each signal. A record whose pid is not a whole number above
 * 1 is reported, never signalled, and the rest still stop.
 *
 * @param {RecordedProcess[]} records The recorded processes
 * @returns {Promise<string[]>} One line per record skipped and per process signalled
 * @throws When /proc is not this PID namespace's, before it signals anything
 */
export async function stopRecorded(records) {
  const targets = ownProcesses(records);
  for (const target of targets) signalIfSame(target, "SIGTERM");
  const deadline = Date.now() + STOP_GRACE_MS;
  while (targets.some(isSameProcess) && Date.now() < deadline) {
    await sleep(READY_POLL_MS);
  }
  const stubborn = targets
    .filter(isSameProcess)
    .filter((target) => signalIfSame(target, "SIGKILL"));
  return [
    ...skippedRecords(records),
    ...targets.map(
      ({ pid }) =>
        `stopped pid ${pid}${stubborn.some((target) => target.pid === pid) ? " (SIGKILL)" : ""}`,
    ),
  ];
}

/**
 * Kills the processes a run recorded and every descendant with SIGKILL at
 * once, for a backend whose database goes next, and resolves once none of
 * them runs. Nothing flushes or shuts down. A zombie whose threads have all
 * exited no longer runs, so one that nothing reaps does not hold the wait.
 * Each is signalled only while its pid still runs the process recorded,
 * checked right before the signal, so a pid another process took while the
 * caller waited is left alone. A record whose pid is not a whole number
 * above 1 is reported, never signalled, and the rest are still killed.
 *
 * @param {RecordedProcess[]} records The recorded processes
 * @returns {Promise<string[]>} One line per record skipped and per process killed
 * @throws When /proc is not this PID namespace's, before it signals anything
 * @throws When a process still runs after the grace period
 */
export async function killRecorded(records) {
  const targets = ownProcesses(records);
  for (const target of targets) signalIfSame(target, "SIGKILL");
  const deadline = Date.now() + STOP_GRACE_MS;
  while (targets.some(isSameProcess)) {
    if (Date.now() >= deadline) {
      const left = targets.filter(isSameProcess).map(({ pid }) => pid);
      throw new Error(`pid ${left.join(", ")} survived SIGKILL`);
    }
    await sleep(KILL_POLL_MS);
  }
  return [
    ...skippedRecords(records),
    ...targets.map(({ pid }) => `killed pid ${pid}`),
  ];
}
