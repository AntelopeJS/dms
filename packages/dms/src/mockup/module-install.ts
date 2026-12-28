import { access } from "node:fs/promises";
import { join } from "node:path";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import {
  isLive,
  listRuntimeModules,
  readDeclarationsSafely,
  type RuntimeModule,
  type StoreCatalogEntry,
  type StoreDeclaration,
} from "../store";

/** The npm package of the DMS itself. */
export const DMS_PACKAGE = "@antelopejs/dms";

/** A catalog module a spec lists, with the npm package that installs it. */
export interface ListedCatalogModule {
  id: string;
  package: string;
}

/**
 * How a project lists its modules. A `standalone` project is run by the `ajs`
 * CLI from its `antelope.config.ts`. An `embedded` one has no such file: a host
 * application, such as an AdonisJS provider, starts the runtime with
 * `createRuntime` and the module list is the `modules` map it passes.
 */
export type ProjectKind = "standalone" | "embedded";

/** How the project lists its modules, and the catalog modules its antelope.config.ts names. */
export interface ProjectDeclarations {
  /** The entries of antelope.config.ts that install a catalog module from npm, by catalog id. */
  declarations: ReadonlyMap<string, StoreDeclaration>;
  /** Why a standalone project's antelope.config.ts does not load, so `declarations` is empty whatever the file names. */
  declarationsError?: string;
  /** How the project adds a module, which the command of a missing one follows. */
  projectKind: ProjectKind;
}

/** What the project has of the catalog modules. */
export interface InstalledModules extends ProjectDeclarations {
  /** The modules the runtime holds, working copies among them. */
  runtime: readonly RuntimeModule[];
}

const CONFIG_FILE = "antelope.config.ts";

/** The kind of the project at `projectPath`: `standalone` when it has an `antelope.config.ts`. */
export async function readProjectKind(
  projectPath: string,
): Promise<ProjectKind> {
  try {
    await access(join(projectPath, CONFIG_FILE));
    return "standalone";
  } catch {
    return "embedded";
  }
}

/** What the project at `projectPath` declares of the modules of `catalog`. */
export async function readProjectDeclarations(
  catalog: readonly StoreCatalogEntry[],
  projectPath: string,
): Promise<ProjectDeclarations> {
  const [{ declarations, error }, projectKind] = await Promise.all([
    readDeclarationsSafely(catalog),
    readProjectKind(projectPath),
  ]);
  return {
    declarations,
    projectKind,
    ...(projectKind === "standalone" &&
      error !== undefined && { declarationsError: error }),
  };
}

/** What the running project has of the modules of `catalog`, and its kind. */
export async function readInstalledModules(
  catalog: readonly StoreCatalogEntry[],
): Promise<InstalledModules> {
  const { projectPath } = await GetRuntimeInfo();
  const [declared, runtime] = await Promise.all([
    readProjectDeclarations(catalog, projectPath),
    listRuntimeModules(),
  ]);
  return { ...declared, runtime: [...runtime.values()] };
}

/** How a project of one kind adds a catalog module. */
export interface InstallStep {
  /** The command the warnings and the store card show, run in the project. */
  command: string;
  /** The arguments `pnpm` runs for {@link command}: the package is one argument of its own, never split. */
  pnpmArguments: readonly string[];
  /** What is left to do once the command ran, before the module loads. */
  afterward: string;
}

/** The step that adds the npm package `packageName` to a project of kind `kind`. */
export function installStep(
  packageName: string,
  kind: ProjectKind,
): InstallStep {
  if (kind === "embedded") {
    return {
      command: `pnpm add ${packageName}`,
      pnpmArguments: ["add", packageName],
      afterward: `add \`'${packageName}': {}\` to the \`modules\` map the host passes to \`createRuntime\`, restart the backend, then rebuild the dashboard with \`pnpm frontend:build\` and restart \`pnpm frontend:start\``,
    };
  }
  const add = ["ajs", "project", "modules", "add", packageName];
  return {
    command: add.join(" "),
    pnpmArguments: ["exec", ...add],
    afterward: "restart the backend",
  };
}

/** The ids of the runtime modules that run `packageName`, from npm or from a working copy. */
export function runningModuleIds(
  packageName: string,
  runtime: readonly RuntimeModule[],
): Set<string> {
  return new Set(
    runtime
      .filter((module) => module.packageName === packageName && isLive(module))
      .map((module) => module.id),
  );
}

/** Why a catalog module is not running: no entry in antelope.config.ts, a file that does not load and so tells nothing, an entry that disables it, or an entry the backend does not run. */
export type ModuleNotRunning =
  | "missing"
  | "unreadable"
  | "disabled"
  | "stopped";

/** How a catalog module the project does not run is not running; none when it runs. */
export function moduleNotRunning(
  { id, package: name }: ListedCatalogModule,
  installed: InstalledModules,
): ModuleNotRunning | undefined {
  if (runningModuleIds(name, installed.runtime).size > 0) return undefined;
  const declaration = installed.declarations.get(id);
  if (declaration === undefined) {
    return installed.declarationsError === undefined ? "missing" : "unreadable";
  }
  return declaration.disabled ? "disabled" : "stopped";
}

/**
 * The reason, in one line, a catalog module the project does not run is not
 * running, naming how to add, enable or start it; none when it runs. A module
 * runs when the runtime holds a live module of its package, from npm or from a
 * working copy.
 */
export function uninstalledModuleReason(
  module: ListedCatalogModule,
  installed: InstalledModules,
): string | undefined {
  const state = moduleNotRunning(module, installed);
  if (state === undefined) return undefined;
  const { id, package: name } = module;
  const installs = `modules: the mockup installs ${id} (${name})`;
  if (state === "missing") {
    const step = installStep(name, installed.projectKind);
    return `${installs}, which the project does not have: run \`${step.command}\` in the project, then ${step.afterward}`;
  }
  if (state === "unreadable")
    return `${installs}, which the backend does not run, and antelope.config.ts does not load, so nothing tells whether the project has it: fix the file, then read the mockup again. Its error: ${installed.declarationsError}`;
  if (state === "disabled")
    return `${installs}, which antelope.config.ts disables: enable it from the Modules page or in antelope.config.ts, then restart the backend`;
  return `${installs}, which antelope.config.ts declares but the backend does not run: read the backend log for why it did not start`;
}

/** One line per module of `modules` the project does not run. */
export function uninstalledModuleFailures(
  modules: readonly ListedCatalogModule[],
  installed: InstalledModules,
): string[] {
  return modules.flatMap((module) => {
    const reason = uninstalledModuleReason(module, installed);
    return reason === undefined ? [] : [reason];
  });
}
