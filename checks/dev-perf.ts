import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { startMongod } from "../packages/dms/e2e/mongo.mjs";
import {
  restartablePort,
  startDetached,
  stopRecorded,
} from "../packages/dms/e2e/processes.mjs";

const USAGE = `usage: node checks/dev-perf.ts <checkout>... [--runs 5] [--clean]

Times the dev loop of each DMS checkout, alternating between them: how long
\`pnpm dev\` takes until every module started, then how long the server takes to
answer with a one-line change of packages/dms/src, and with its revert. It
starts its own MongoDB, and one start per checkout warms the module cache first.
--clean deletes every dist before each start, as after a clone.

Each checkout needs \`pnpm install\`. Compare only runs of one machine.`;

const EDITED = "packages/dms/src/implementations/dms-auth/oauth/metadata.ts";
const EDITED_VALUE = 'resource_name: "DMS"';
const ANSWER_PATH = "/.well-known/oauth-protected-resource";
const STARTED = "Started modules";
const RELOAD_FAILED = "Failed to reload module";
const COMPILED = [
  "packages/interface-dms",
  "packages/interface-dms-builder",
  "packages/dms-design",
  "packages/dms",
  "packages/dms/playground",
];
const POLL_MS = 25;
const LIMIT_MS = 180_000;
/** Lets the start of a reloaded module end before the next change. */
const SETTLE_MS = 3000;
const MS_PER_SECOND = 1000;

/** Aborted by the first Ctrl+C or SIGTERM, which ends the wait in progress so the edited source and the processes are put back. A second one ends the bench at once. */
const interrupted = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => interrupted.abort());

const AnswerSchema = z.object({ resource_name: z.string() });

interface Times {
  start: number[];
  reload: number[];
}

const pause = (ms: number) =>
  sleep(ms, undefined, { signal: interrupted.signal });

async function secondsUntil(
  what: string,
  holds: () => boolean | Promise<boolean>,
): Promise<number> {
  const start = performance.now();
  while (!(await holds())) {
    if (performance.now() - start > LIMIT_MS)
      throw new Error(`${what} took more than ${LIMIT_MS} ms`);
    await pause(POLL_MS);
  }
  return (performance.now() - start) / MS_PER_SECOND;
}

async function answeredName(port: number): Promise<string | undefined> {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}${ANSWER_PATH}`);
    return answer.ok
      ? AnswerSchema.parse(await answer.json()).resource_name
      : undefined;
  } catch {
    return undefined;
  }
}

async function timeReloads(
  checkout: string,
  port: number,
  log: string,
): Promise<number[]> {
  const file = join(checkout, EDITED);
  const source = readFileSync(file, "utf8");
  if (source.split(EDITED_VALUE).length !== 2)
    throw new Error(`${file} does not hold ${EDITED_VALUE} once`);
  const answers = (name: string) => async () => {
    if (readFileSync(log, "utf8").includes(RELOAD_FAILED))
      throw new Error(`a reload failed: see ${log}`);
    return (await answeredName(port)) === name;
  };
  try {
    await pause(SETTLE_MS);
    writeFileSync(
      file,
      source.replace(EDITED_VALUE, 'resource_name: "DMS edited"'),
    );
    const edit = await secondsUntil("the reload", answers("DMS edited"));
    await pause(SETTLE_MS);
    writeFileSync(file, source);
    const revert = await secondsUntil("the reload", answers("DMS"));
    await pause(SETTLE_MS);
    return [edit, revert];
  } finally {
    writeFileSync(file, source);
  }
}

async function timeRun(
  checkout: string,
  mongoUrl: string,
  logs: string,
): Promise<{ start: number; reload: number[] }> {
  if (values.clean)
    for (const folder of COMPILED)
      rmSync(join(checkout, folder, "dist"), { recursive: true, force: true });
  const port = await restartablePort(new Set<number>());
  const backend = startDetached({
    name: `dev-${port}`,
    program: "pnpm",
    args: ["dev"],
    cwd: join(checkout, "packages/dms"),
    env: {
      ...process.env,
      PORT: String(port),
      MONGO_URL: mongoUrl,
      MONGO_DATABASE: `dev_perf_${checkouts.indexOf(checkout)}`,
    },
    logs,
  });
  try {
    const start = await secondsUntil("the start", () =>
      readFileSync(backend.log, "utf8").includes(STARTED),
    );
    if ((await answeredName(port)) !== "DMS")
      throw new Error(`the started DMS does not answer: see ${backend.log}`);
    return { start, reload: await timeReloads(checkout, port, backend.log) };
  } finally {
    await stopRecorded([backend]);
  }
}

function summary(times: number[]): string {
  const sorted = times.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const median =
    ((sorted[Math.floor(middle)] ?? 0) + (sorted[Math.ceil(middle)] ?? 0)) / 2;
  return `${median.toFixed(1)} s (${sorted[0]?.toFixed(1)} to ${sorted.at(-1)?.toFixed(1)}, ${sorted.length} runs)`;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: "string", default: "5" },
    clean: { type: "boolean", default: false },
  },
});
const checkouts = positionals.map((path) => resolve(path));
const runs = Number(values.runs);
if (checkouts.length === 0 || !Number.isInteger(runs) || runs < 1) {
  console.error(USAGE);
  process.exit(2);
}

const folder = mkdtempSync(join(tmpdir(), "dev-perf-"));
const logs = join(folder, "logs");
mkdirSync(logs);
const mongod = await startMongod({ mongo: join(folder, "mongo"), logs }, [
  resolve("packages/dms"),
]);
const times = new Map<string, Times>(
  checkouts.map((checkout) => [checkout, { start: [], reload: [] }]),
);
try {
  for (let run = 0; run <= runs; run += 1) {
    for (const [checkout, { start, reload }] of times) {
      const measured = await timeRun(checkout, mongod.url, logs);
      console.log(
        `${run === 0 ? "warm-up" : `run ${run}`} ${checkout}: start ${measured.start.toFixed(1)} s, reload ${measured.reload.map((time) => time.toFixed(1)).join(" and ")} s`,
      );
      if (run === 0) continue;
      start.push(measured.start);
      reload.push(...measured.reload);
    }
  }
} finally {
  await stopRecorded([mongod.record]);
}

console.log(`\n${cpus().length} × ${cpus()[0]?.model}, logs in ${logs}\n`);
console.log("| Checkout | Start | Reload |\n| --- | --- | --- |");
for (const [checkout, { start, reload }] of times)
  console.log(`| ${checkout} | ${summary(start)} | ${summary(reload)} |`);
