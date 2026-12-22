import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const RUNS_ENV = "RECORDING_NPM_RUNS";

/** An `npm` that writes its arguments down and fails, as one with no registry to ask. */
const NPM_SCRIPT = `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
appendFileSync(process.env.${RUNS_ENV}, process.argv.slice(2).join(" ") + "\\n");
process.exit(1);
`;

/** The `npm.cmd` that cmd.exe finds on Windows, running the script beside it with this Node. */
const NPM_CMD_SHIM = `@"${process.execPath}" "%~dp0npm" %*\r\n`;

/** The `npm` that this process runs from {@link recordNpm} until `restore`. */
export interface RecordingNpm {
  /** The arguments of each run so far, one line per run. */
  runs(): Promise<string[]>;
  restore(): Promise<void>;
}

/** Puts an `npm` first on this process's `PATH` that records each run and answers nothing. */
export async function recordNpm(): Promise<RecordingNpm> {
  const folder = await mkdtemp(path.join(tmpdir(), "dms-recording-npm-"));
  const binFolder = path.join(folder, "bin");
  const runsFile = path.join(folder, "runs");
  await mkdir(binFolder);
  await writeFile(path.join(binFolder, "npm"), NPM_SCRIPT, { mode: 0o755 });
  await writeFile(path.join(binFolder, "npm.cmd"), NPM_CMD_SHIM);
  await writeFile(runsFile, "");
  const originalPath = process.env.PATH;
  process.env[RUNS_ENV] = runsFile;
  process.env.PATH = `${binFolder}${path.delimiter}${originalPath}`;
  return {
    async runs() {
      const lines = (await readFile(runsFile, "utf-8")).split("\n");
      return lines.filter((line) => line !== "");
    },
    async restore() {
      process.env.PATH = originalPath;
      delete process.env[RUNS_ENV];
      await rm(folder, { recursive: true, force: true });
    },
  };
}
