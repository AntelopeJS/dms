import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Node, Project } from "ts-morph";
import type {
  FileChange,
  OpResult,
  ProjectConfigResult,
  ProjectConfigStep,
  ProjectVariable,
} from "@antelopejs/interface-dms-builder";
import {
  assignsVariable,
  envAssignments,
  envLine,
  envValue,
  VARIABLE_NAME,
  withEnvLine,
  withoutEnvLine,
} from "./env-lines";
import { replaceFile, writeFileAtomically } from "./atomic-write";
import { ancestors } from "./file-paths";
import { shadowing } from "./inherited-variables";
import { configObject, findConfigFile, propertyNamed } from "./modules";
import { invalidConfig } from "./ops";
import { configureProject } from "./project-config-ops";

const ENV_FILE = ".env";
const ENV_OVERRIDES = "envOverrides";
const ENV_EXAMPLE = ".env.example";
const OWNER_ONLY = 0o600;
const UNQUOTABLE = /["\n\r]/;

/** A variable the builder may not write, and why. */
export class EnvRefusal extends Error {}

function refuse(message: string): never {
  throw new EnvRefusal(message);
}

/** The variables `envOverrides` maps, the only ones the builder writes. */
function overriddenVariables(configPath: string): Set<string> {
  const file = new Project({ useInMemoryFileSystem: true }).createSourceFile(
    configPath,
    fs.readFileSync(configPath, "utf8"),
  );
  const root = configObject(file);
  const overrides =
    root && propertyNamed(root, ENV_OVERRIDES)?.getInitializer();
  if (!Node.isObjectLiteralExpression(overrides)) {
    return new Set();
  }
  return new Set(
    overrides
      .getProperties()
      .filter(Node.isPropertyAssignment)
      .map((property) => property.getName().replace(/^["']|["']$/g, "")),
  );
}

const GIT_IGNORED = 0;
const GIT_NOT_IGNORED = 1;
const GIT_DIRECTORY = ".git";

function insideRepository(directory: string): boolean {
  for (const current of ancestors(path.resolve(directory))) {
    if (fs.existsSync(path.join(current, GIT_DIRECTORY))) {
      return true;
    }
  }
  return false;
}

/** Why git might commit the project's `.env`: git does not ignore it, or could not say whether it does. */
export type EnvCommitRisk = "not_ignored" | "unknown";

const COMMIT_RISK_TEXT: Record<EnvCommitRisk, string> = {
  not_ignored: `${ENV_FILE} is not ignored by git, so the builder does not write to it`,
  unknown: `git could not say whether ${ENV_FILE} is ignored, so the builder does not write to it`,
};

/**
 * Why the builder cannot write `.env` in `directory`, when git might commit it: nothing outside a
 * repository, and inside one only a file git answers it ignores. A git that fails or is missing
 * refuses too.
 */
function commitRisk(directory: string): EnvCommitRisk | undefined {
  if (!insideRepository(directory)) {
    return undefined;
  }
  const checked = spawnSync("git", ["check-ignore", "-q", ENV_FILE], {
    cwd: directory,
  });
  if (checked.status === GIT_IGNORED) {
    return undefined;
  }
  return checked.status === GIT_NOT_IGNORED ? "not_ignored" : "unknown";
}

/** Where the project's `.env` sits: beside its configuration. */
export function projectEnvFile(): string | undefined {
  const configPath = findConfigFile();
  return configPath && path.join(path.dirname(configPath), ENV_FILE);
}

/** Why the builder may not write the project's `.env`, when git might commit it; nothing when it may, or the project has no configuration. */
export function projectEnvRisk(): EnvCommitRisk | undefined {
  const configPath = findConfigFile();
  return configPath === undefined
    ? undefined
    : commitRisk(path.dirname(configPath));
}

/**
 * A variable's value in the project's `.env`, for the builder's own use: a caller answers what it
 * reads from it, never the value itself.
 */
export function projectVariable(name: string): string | undefined {
  const file = projectEnvFile();
  if (!VARIABLE_NAME.test(name) || !file || !fs.existsSync(file)) {
    return undefined;
  }
  return envValue(fs.readFileSync(file, "utf8"), name);
}

/** A file of the project's `.env` family with lines taken out: what it held, and holds after. */
export interface EnvRemoval {
  change: FileChange;
  before: string;
  after: string;
}

/** The unified hunks taking out the lines that assign `names`, each showing the name and never the value. */
function removalHunks(text: string, names: Set<string>): string {
  let removed = 0;
  return envAssignments(text)
    .filter(({ name }) => names.has(name))
    .map(({ name, start, end }) => {
      const line = text.slice(0, start).split("\n").length;
      const count = text.slice(start, end).split("\n").length;
      const hunk = [
        `@@ -${line},${count} +${line - 1 - removed},0 @@`,
        `-${name}=…`,
        ...Array.from({ length: count - 1 }, () => "-…"),
      ];
      removed += count;
      return hunk.join("\n");
    })
    .join("\n");
}

/**
 * The lines assigning `names` taken out of the project's `.env` and `.env.example`, for each that
 * has one. A change shows the names taken out, never their values.
 */
export function variableRemovals(names: string[]): EnvRemoval[] {
  const envFile = projectEnvFile();
  if (!envFile) {
    return [];
  }
  const files = [envFile, path.join(path.dirname(envFile), ENV_EXAMPLE)];
  return files
    .filter((file) => fs.existsSync(file))
    .flatMap((file) => {
      const before = fs.readFileSync(file, "utf8");
      const removed = names.filter(
        (name) => VARIABLE_NAME.test(name) && assignsVariable(before, name),
      );
      if (removed.length === 0) {
        return [];
      }
      const after = removed.reduce(withoutEnvLine, before);
      const diff = removalHunks(before, new Set(removed));
      return [{ change: { path: file, kind: "modify", diff }, before, after }];
    });
}

/**
 * Writes a file of the project's `.env` family whole or not at all. One that exists keeps its
 * permissions; a new one is readable by its owner only.
 */
function writeEnvFile(file: string, text: string): void {
  if (fs.existsSync(file)) {
    replaceFile(file, text);
  } else {
    writeFileAtomically(file, Buffer.from(text), OWNER_ONLY);
  }
}

/** Writes each file as `pick` gives it. */
export function writeEnvFiles(
  removals: EnvRemoval[],
  pick: (removal: EnvRemoval) => string,
): void {
  for (const removal of removals) {
    writeEnvFile(removal.change.path, pick(removal));
  }
}

/**
 * Sets a variable `envOverrides` maps in the project's `.env`, for development. It refuses when the
 * project is in a git repository that does not ignore `.env`, so a value written here never
 * reaches a commit, and when the environment that started the project holds another value for it,
 * which the project would keep. The value is never answered. `mapped` names the variables
 * `envOverrides` will map, for a batch about to be written; by default, those it maps now.
 */
export function setProjectVariable(
  name: string,
  value: string,
  mapped?: Set<string>,
): string {
  return writeVariable(name, value, (configPath) => {
    if (!(mapped ?? overriddenVariables(configPath)).has(name)) {
      refuse(`${name} is not in the configuration's envOverrides`);
    }
  });
}

/**
 * Sets a variable the project reads from its environment itself, with no `envOverrides` entry, in
 * the project's `.env`, for development. It refuses as {@link setProjectVariable} does. The value
 * is never answered.
 */
export function setEnvironmentVariable(name: string, value: string): string {
  return writeVariable(name, value);
}

function writeVariable(
  name: string,
  value: string,
  checkMapped?: (configPath: string) => void,
): string {
  const configPath =
    findConfigFile() ?? refuse("the project has no configuration");
  if (!VARIABLE_NAME.test(name)) {
    refuse(`${name} is not a variable name`);
  }
  checkMapped?.(configPath);
  if (value === "" || UNQUOTABLE.test(value)) {
    refuse(`the value of ${name} is empty, or holds a quote or a line break`);
  }
  const shadowed = shadowing(name, value);
  if (shadowed) {
    refuse(shadowed);
  }
  const directory = path.dirname(configPath);
  const risk = commitRisk(directory);
  if (risk) {
    refuse(COMMIT_RISK_TEXT[risk]);
  }
  const line =
    envLine(name, value) ??
    refuse(
      `the value of ${name} holds \\n or \\r beside both ' and \`, so .env cannot hold it as it is`,
    );
  const file = path.join(directory, ENV_FILE);
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  writeEnvFile(file, withEnvLine(before, name, line));
  return file;
}

function stepVariables(steps: ProjectConfigStep[]): Set<string> {
  return new Set(
    steps.flatMap((step) =>
      "entry" in step ? Object.values(step.entry?.env ?? {}) : [],
    ),
  );
}

/** What the project's `.env` holds, or nothing when there is none. */
export function envFileText(): string | undefined {
  const file = projectEnvFile();
  return file && fs.existsSync(file)
    ? fs.readFileSync(file, "utf8")
    : undefined;
}

/** Puts the project's `.env` back as `before` held it, or removes it when there was none. */
export function restoreProjectEnv(before: string | undefined): void {
  const file = projectEnvFile();
  if (!file) {
    return;
  }
  if (before === undefined) {
    fs.rmSync(file, { force: true });
    return;
  }
  writeEnvFile(file, before);
}

/**
 * Writes a batch and the development values of variables it maps: `.env` first, after a dry run
 * accepted the batch, so the configuration never names a variable whose value failed to be
 * written. When `.env` refuses one, nothing else is written either, and when the batch fails after
 * it, or throws, `.env` goes back to what it held, or goes when there was none.
 */
export function configureProjectWithVariables(
  steps: ProjectConfigStep[],
  variables: ProjectVariable[],
): OpResult<ProjectConfigResult> {
  const checked = configureProject(steps, { dryRun: true });
  if (!checked.ok) {
    return checked;
  }
  const before = envFileText();
  const mapped = stepVariables(steps);
  try {
    for (const variable of variables) {
      setProjectVariable(variable.name, variable.value, mapped);
    }
  } catch (error) {
    restoreProjectEnv(before);
    if (error instanceof EnvRefusal) {
      return invalidConfig<ProjectConfigResult>(error.message);
    }
    throw error;
  }
  let configured: OpResult<ProjectConfigResult>;
  try {
    configured = configureProject(steps);
  } catch (error) {
    restoreProjectEnv(before);
    throw error;
  }
  if (!configured.ok) {
    restoreProjectEnv(before);
  }
  return configured;
}
