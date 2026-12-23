import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";

const FOLDER_ENV = "RECORDING_NPM_FOLDER";
const RUNS_FILE = "runs";
const ANSWERS_FILE = "answers.json";
const STARTED = "started ";
const ENDED = "ended ";
/** How long an `npm` with answers runs unless told, so runs made together overlap. */
const ANSWER_DELAY_MS = 200;

const NPM_SCRIPT = `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const folder = process.env.${FOLDER_ENV};
const record = (mark) => appendFileSync(join(folder, "${RUNS_FILE}"), mark + process.argv.slice(2).join(" ") + "\\n");
const answersFile = join(folder, "${ANSWERS_FILE}");
record("${STARTED}");
const end = (code) => { record("${ENDED}"); process.exitCode = code; };
const { answers, delayMs } = existsSync(answersFile) ? JSON.parse(readFileSync(answersFile, "utf8")) : {};
if (!answers) end(1);
else setTimeout(() => {
  const spec = process.argv[3];
  const isAnswered = process.argv[2] === "view" && Object.hasOwn(answers, spec);
  if (isAnswered) process.stdout.write(process.argv.includes("--json") ? JSON.stringify(answers[spec]) : String(answers[spec]));
  end(isAnswered ? 0 : 1);
}, delayMs);
`;

/** The `npm.cmd` that cmd.exe finds on Windows, running the script beside it with this Node. */
const NPM_CMD_SHIM = `@"${process.execPath}" "%~dp0npm" %*\r\n`;

export interface RecordingNpm {
  /** The arguments of each run, in the order they started. */
  runs(): Promise<string[]>;
  /** How many runs came to their end: one that was killed did not. */
  ended(): Promise<number>;
  /** The most runs that overlapped. */
  mostAtOnce(): Promise<number>;
  /** Makes `npm view <spec>` print the answer under `<spec>` after `delayMs`; every other run still fails. */
  answer(bySpec: Record<string, JsonValue>, delayMs?: number): Promise<void>;
  restore(): Promise<void>;
}

/** Puts an `npm` first on this process's `PATH` that records each run, and answers nothing until told what to. */
export async function recordNpm(): Promise<RecordingNpm> {
  const folder = await mkdtemp(path.join(tmpdir(), "dms-recording-npm-"));
  const binFolder = path.join(folder, "bin");
  const runsFile = path.join(folder, RUNS_FILE);
  await mkdir(binFolder);
  await writeFile(path.join(binFolder, "npm"), NPM_SCRIPT, { mode: 0o755 });
  await writeFile(path.join(binFolder, "npm.cmd"), NPM_CMD_SHIM);
  await writeFile(runsFile, "");
  const originalPath = process.env.PATH;
  process.env[FOLDER_ENV] = folder;
  process.env.PATH = `${binFolder}${path.delimiter}${originalPath}`;
  const marks = async (): Promise<string[]> =>
    (await readFile(runsFile, "utf-8")).split("\n");
  return {
    async runs() {
      return (await marks())
        .filter((mark) => mark.startsWith(STARTED))
        .map((mark) => mark.slice(STARTED.length));
    },
    async ended() {
      return (await marks()).filter((mark) => mark.startsWith(ENDED)).length;
    },
    async mostAtOnce() {
      let running = 0;
      let most = 0;
      for (const mark of await marks()) {
        if (mark.startsWith(STARTED)) running += 1;
        else if (mark.startsWith(ENDED)) running -= 1;
        most = Math.max(most, running);
      }
      return most;
    },
    async answer(bySpec, delayMs = ANSWER_DELAY_MS) {
      await writeFile(
        path.join(folder, ANSWERS_FILE),
        JSON.stringify({ answers: bySpec, delayMs }),
      );
    },
    async restore() {
      process.env.PATH = originalPath;
      delete process.env[FOLDER_ENV];
      await rm(folder, { recursive: true, force: true });
    },
  };
}
