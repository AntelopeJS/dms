import { readdirSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import type { AntelopeConfig } from "@antelopejs/interface-core/config";

const LOAD_TIMEOUT_MS = 15_000;

export type CoreModule = typeof import("@antelopejs/core");
type Loader = InstanceType<CoreModule["ConfigLoader"]>;
type FileSystem = ConstructorParameters<CoreModule["ConfigLoader"]>[0];
type ConfigLoading = ReturnType<Loader["load"]>;
/**
 * What `ConfigLoader.load` reads the file through: core declares it private and untyped, so a core
 * that renames it fails the module store's tests rather than the build.
 */
type ReadSource = (...args: unknown[]) => Promise<AntelopeConfig>;

function isReadSource(value: unknown): value is ReadSource {
  return value instanceof Function;
}

/** Which project's configuration to load, and for which environment. */
interface ProjectConfigRequest {
  projectPath: string;
  /** The configuration file; core finds it in the project when left out. */
  configPath?: string;
  environment: string;
  /** Changes what the file declares before core expands it. */
  adjust?: (source: AntelopeConfig) => AntelopeConfig;
}

function refuseWrite(): Promise<never> {
  return Promise.reject(
    new Error("loading the project configuration never writes to it"),
  );
}

/** The files core's loader reads, through `node:fs`; it never writes while it resolves. */
const READ_ONLY_FILE_SYSTEM: FileSystem = {
  readFile: (file) => fs.readFile(file),
  readFileString: (file, encoding = "utf8") => fs.readFile(file, encoding),
  readdir: (directory) => fs.readdir(directory),
  stat: (file) => fs.stat(file),
  exists: (file) =>
    fs.access(file).then(
      () => true,
      () => false,
    ),
  access: (file) => fs.access(file),
  writeFile: refuseWrite,
  mkdir: refuseWrite,
  rm: refuseWrite,
  copyFile: refuseWrite,
  rename: refuseWrite,
};

/**
 * Removes the variables core's loader added from the project's `.env`. A value it replaced, or
 * removed, stays as it left it: core records the values it set from `.env`, and the next start
 * replaces exactly those, so an older value put back would outlive every restart.
 */
function removeAdded(before: NodeJS.ProcessEnv): void {
  for (const name of Object.keys(process.env)) {
    if (!Object.hasOwn(before, name)) {
      delete process.env[name];
    }
  }
}

/** Calls core's loader, removing what it added before anything else runs. */
function startLoad(
  core: CoreModule,
  { projectPath, configPath, environment, adjust }: ProjectConfigRequest,
  before: NodeJS.ProcessEnv,
): ConfigLoading {
  try {
    const loader = new core.ConfigLoader(READ_ONLY_FILE_SYSTEM);
    if (adjust) {
      const read: unknown = loader["loadConfigSource"];
      if (!isReadSource(read)) {
        throw new Error(
          "this @antelopejs/core reads the configuration another way",
        );
      }
      loader["loadConfigSource"] = (...args: unknown[]) =>
        read.apply(loader, args).then(adjust);
    }
    return loader.load(projectPath, environment, configPath);
  } finally {
    removeAdded(before);
  }
}

const ENV_FILE = /^\.env(\..+)?$/;

function envFileNames(file: string): string[] {
  try {
    return Object.keys(parseEnv(readFileSync(file, "utf8")));
  } catch {
    return [];
  }
}

/**
 * The names the project's env files define: every `.env`, `.env.<suffix>` beside its
 * configuration, which the configuration's own loaders (`process.loadEnvFile`, dotenv) read.
 */
function projectEnvNames(directory: string): Set<string> {
  let files: string[];
  try {
    files = readdirSync(directory).filter((name) => ENV_FILE.test(name));
  } catch {
    files = [];
  }
  return new Set(
    files.flatMap((name) => envFileNames(path.join(directory, name))),
  );
}

/**
 * Removes the variables a load added that the project's env files define, as the configuration's
 * own loaders set them; a variable other code sets meanwhile, and none of them defines, stays.
 */
function dropAdded(directory: string, before: NodeJS.ProcessEnv): void {
  for (const name of projectEnvNames(directory)) {
    if (!Object.hasOwn(before, name)) {
      delete process.env[name];
    }
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`it took over ${LOAD_TIMEOUT_MS / 1000} s`)),
      LOAD_TIMEOUT_MS,
    );
    timer.unref();
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}

/**
 * Loads the project configuration as core does at a start, and adds no variable to `process.env`.
 * Core reads the project's `.env` synchronously, before the loader's first `await`, so what it added
 * is removed before any other code runs; a value it replaced from `.env` is the one core records and
 * the next start replaces. A configuration may also load a `.env` itself (`process.loadEnvFile`,
 * which the builder writes when it maps a variable) while it is evaluated, later: once the load
 * settles, the variables it added are removed too. `loadEnvFile` never overwrites a variable already
 * set, so no other is changed.
 */
export function loadProjectConfig(
  core: CoreModule,
  request: ProjectConfigRequest,
): ConfigLoading {
  const before = { ...process.env };
  return withTimeout(
    startLoad(core, request, before).finally(() =>
      dropAdded(request.projectPath, before),
    ),
  );
}
