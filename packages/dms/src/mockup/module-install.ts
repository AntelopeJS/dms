import { isLive, type RuntimeModule, type StoreDeclaration } from "../store";

/** A catalog module a spec lists, with the npm package that installs it. */
export interface ListedCatalogModule {
  id: string;
  package: string;
}

/** What the project has of the catalog modules. */
export interface InstalledModules {
  /** The entries of antelope.config.ts that install a catalog module from npm, by catalog id. */
  declarations: ReadonlyMap<string, StoreDeclaration>;
  /** The modules the runtime holds, working copies among them. */
  runtime: readonly RuntimeModule[];
}

const ADD_MODULE_ARGUMENTS = ["project", "modules", "add"] as const;

/** The command that adds the npm package `packageName` to the project, as the warnings and the store card show it. */
export function installCommand(packageName: string): string {
  return ["ajs", ...ADD_MODULE_ARGUMENTS, packageName].join(" ");
}

/**
 * The arguments `pnpm` runs to execute {@link installCommand}: `packageName`
 * is one argument of its own, whatever it holds, never split into several.
 */
export function installArguments(packageName: string): string[] {
  return ["exec", "ajs", ...ADD_MODULE_ARGUMENTS, packageName];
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

/**
 * The reason, in one line, a catalog module the project does not run is not
 * running, naming how to add, enable or start it; none when it runs. A module
 * runs when the runtime holds a live module of its package, from npm or from a
 * working copy.
 */
export function uninstalledModuleReason(
  { id, package: name }: ListedCatalogModule,
  installed: InstalledModules,
): string | undefined {
  if (runningModuleIds(name, installed.runtime).size > 0) return undefined;
  const declaration = installed.declarations.get(id);
  const installs = `modules: the mockup installs ${id} (${name})`;
  if (declaration === undefined)
    return `${installs}, which the project does not have: run \`${installCommand(name)}\` in the project, then restart the backend`;
  if (declaration.disabled)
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
