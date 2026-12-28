import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { JsonValue } from "@antelopejs/interface-dms/json";

const run = promisify(execFile);
const FOLDER_ENV = "RECORDING_NPM_FOLDER";
const RUNS_FILE = "runs";
const ANSWERS_FILE = "answers.json";
const ARCHIVES_FOLDER = "archives";
const LINKED_PACKAGES = path.resolve(__dirname, "../../../node_modules");
const STARTED = "started ";
const ENDED = "ended ";
/** How long an `npm` with answers runs unless told, so runs made together overlap. */
const ANSWER_DELAY_MS = 200;

const NPM_SCRIPT = `#!/usr/bin/env node
const { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync } = require("node:fs");
const { dirname, join } = require("node:path");
const folder = process.env.${FOLDER_ENV};
const record = (mark) => appendFileSync(join(folder, "${RUNS_FILE}"), mark + process.argv.slice(2).join(" ") + "\\n");
const answersFile = join(folder, "${ANSWERS_FILE}");
record("${STARTED}");
const end = (code) => { record("${ENDED}"); process.exitCode = code; };
const archive = process.argv[3]?.replace("/", "-") + ".tgz";
const archivePath = join(folder, "${ARCHIVES_FOLDER}", archive);
const commands = {
  pack() {
    if (!existsSync(archivePath)) return false;
    const at = process.argv.indexOf("--pack-destination");
    copyFileSync(archivePath, join(at < 0 ? "." : process.argv[at + 1], archive));
    process.stdout.write(archive + "\\n");
    return true;
  },
  install() {
    const { dependencies = {} } = JSON.parse(readFileSync("package.json", "utf8"));
    for (const name of Object.keys(dependencies)) {
      const link = join("node_modules", name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(join(${JSON.stringify(LINKED_PACKAGES)}, name), link, "junction");
    }
    return true;
  },
};
const { answers, delayMs } = existsSync(answersFile) ? JSON.parse(readFileSync(answersFile, "utf8")) : {};
const command = existsSync(join(folder, "${ARCHIVES_FOLDER}")) ? commands[process.argv[2]] : undefined;
if (command) end(command() ? 0 : 1);
else if (!answers) end(1);
else setTimeout(() => {
  const spec = process.argv[3];
  const isAnswered = process.argv[2] === "view" && Object.hasOwn(answers, spec);
  if (isAnswered) process.stdout.write(process.argv.includes("--json") || process.env.npm_config_json === "true" ? JSON.stringify(answers[spec]) : String(answers[spec]));
  end(isAnswered ? 0 : 1);
}, delayMs);
`;

/** The `npm.cmd` that cmd.exe finds on Windows, running the script beside it with this Node. */
const NPM_CMD_SHIM = `@"${process.execPath}" "%~dp0npm" %*\r\n`;

interface PublishedManifest {
  name: string;
  version: string;
  [field: string]: JsonValue;
}

export interface RecordingNpm {
  /** The arguments of each run, in the order they started. */
  runs(): Promise<string[]>;
  /** How many runs came to their end: one that was killed did not. */
  ended(): Promise<number>;
  /** The most runs that overlapped. */
  mostAtOnce(): Promise<number>;
  /** Makes `npm view <spec>` print the answer under `<spec>` after `delayMs`; every other run still fails. */
  answer(bySpec: Record<string, JsonValue>, delayMs?: number): Promise<void>;
  /**
   * Makes `npm pack <name>@<version>` write an archive of `files` and that manifest. From the first
   * archive on, `npm install` links what the package in its folder depends on from this checkout.
   */
  publish(
    manifest: PublishedManifest,
    files: Record<string, string>,
  ): Promise<void>;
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
    async publish(manifest, files) {
      const spec = `${manifest.name}@${manifest.version}`.replace("/", "-");
      const source = path.join(folder, spec);
      await mkdir(path.join(source, "package"), { recursive: true });
      await mkdir(path.join(folder, ARCHIVES_FOLDER), { recursive: true });
      const contents = {
        ...files,
        "package.json": JSON.stringify(manifest),
      };
      for (const [name, content] of Object.entries(contents)) {
        await writeFile(path.join(source, "package", name), content);
      }
      await run("tar", ["-czf", "package.tgz", "package"], { cwd: source });
      await rename(
        path.join(source, "package.tgz"),
        path.join(folder, ARCHIVES_FOLDER, `${spec}.tgz`),
      );
    },
    async restore() {
      process.env.PATH = originalPath;
      delete process.env[FOLDER_ENV];
      await rm(folder, { recursive: true, force: true });
    },
  };
}
