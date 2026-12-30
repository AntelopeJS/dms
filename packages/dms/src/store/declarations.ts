import type {
  AntelopeConfig,
  AntelopeModuleConfig,
  ModuleSourcePackage,
} from "@antelopejs/interface-core/config";
import {
  ListModuleDeclarations,
  type ModuleDeclaration,
  type ModuleDeclarationChanges,
  type ModuleDefinition,
  RemoveModuleDeclaration,
  SaveModuleDeclaration,
} from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import {
  type CoreModule,
  loadProjectConfig,
} from "../utils/load-project-config";
import type { StoreCatalogEntry, StoreDeclaration } from "./types";

export const PACKAGE_SOURCE_TYPE = "package" as const;

export interface PackageSource {
  type: string;
  package?: string;
  version?: string;
  /** A git source's repository URL. */
  remote?: string;
}

function packageSource(
  declaration: ModuleDeclaration,
): PackageSource | undefined {
  const { source } = declaration;
  return source?.type === PACKAGE_SOURCE_TYPE ? source : undefined;
}

/**
 * The entries of antelope.config.ts that install a catalog module from npm,
 * by catalog id. An entry from a local folder or git is the developer's
 * working copy: the store leaves it out.
 */
export async function listCatalogDeclarations(
  catalog: readonly StoreCatalogEntry[],
): Promise<Map<string, StoreDeclaration>> {
  const declarations = await ListModuleDeclarations();
  const byPackage = new Map(catalog.map((entry) => [entry.package, entry.id]));
  const result = new Map<string, StoreDeclaration>();
  for (const [key, declaration] of Object.entries(declarations)) {
    const source = packageSource(declaration);
    const id = source?.package ? byPackage.get(source.package) : undefined;
    if (!id || !source?.package || result.has(id)) continue;
    result.set(id, {
      key,
      package: source.package,
      range: source.version ?? "",
      disabled: declaration.disabled === true,
      config: declaration.config,
    });
  }
  return result;
}

/** The entries {@link listCatalogDeclarations} reads, or none with the reason antelope.config.ts did not load. */
export interface DeclarationsRead {
  declarations: Map<string, StoreDeclaration>;
  error?: string;
}

/** {@link listCatalogDeclarations} that answers why the file does not load instead of rejecting. */
export async function readDeclarationsSafely(
  catalog: readonly StoreCatalogEntry[],
): Promise<DeclarationsRead> {
  try {
    return { declarations: await listCatalogDeclarations(catalog) };
  } catch (error) {
    return {
      declarations: new Map(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** What a start hands a module besides its source. */
export type StartDefinition = Pick<
  ModuleDefinition,
  "config" | "connections" | "exportPriority" | "disabledExports"
>;

function isLongForm(
  entry: string | AntelopeModuleConfig,
): entry is AntelopeModuleConfig {
  return entry instanceof Object;
}

async function loadCore(): Promise<CoreModule> {
  try {
    return await import("@antelopejs/core");
  } catch (error) {
    throw new Error(
      "The store cannot load @antelopejs/core, which reads antelope.config.ts as a start does. Install it in the project, then try again.",
      { cause: error },
    );
  }
}

/**
 * The entry `key` as a start would run it, for the launch environment: its
 * `environments` override, `antelope.<key>.json` and `envOverrides` applied.
 * A disabled entry reads as an enabled one, so it can be loaded before the
 * file says it is.
 */
export async function startDefinition(key: string): Promise<StartDefinition> {
  const core = await loadCore();
  const { env, projectPath } = await GetRuntimeInfo();
  const environment = env || core.DEFAULT_ENV;
  const enable = ({ modules }: Partial<AntelopeConfig> = {}) => {
    if (!modules || !Object.hasOwn(modules, key)) return;
    const entry = modules[key];
    if (isLongForm(entry)) delete entry.disabled;
  };
  const config = await loadProjectConfig(core, {
    projectPath,
    environment,
    adjust: (source) => {
      enable(source);
      enable(source.environments?.[environment]);
      return source;
    },
  });
  const entry = Object.hasOwn(config.modules, key)
    ? config.modules[key]
    : undefined;
  if (!entry) {
    throw new Error(`antelope.config.ts loads no module "${key}"`);
  }
  return {
    config: entry.config,
    connections: entry.importOverrides,
    exportPriority: entry.exportPriority,
    disabledExports: entry.disabledExports,
  };
}

/** Whether antelope.config.ts has an entry under `key`, whatever its source. */
export async function hasDeclaration(key: string): Promise<boolean> {
  const declarations = await ListModuleDeclarations();
  return Object.hasOwn(declarations, key);
}

async function writeConfig(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`antelope.config.ts could not be written: ${reason}`, {
      cause: error,
    });
  }
}

export function saveDeclaration(
  key: string,
  changes: ModuleDeclarationChanges,
): Promise<void> {
  return writeConfig(() => SaveModuleDeclaration(key, changes));
}

export function removeDeclaration(key: string): Promise<void> {
  return writeConfig(() => RemoveModuleDeclaration(key));
}

/**
 * The entry the store writes for `packageName` at version `range`: a required
 * module, and an `optional` flag an earlier write left is removed. The runtime
 * starts an optional module after every other one has started, so it would
 * provide no interface and run no migration at boot.
 */
export function packageDeclaration(
  packageName: string,
  range: string,
): ModuleDeclarationChanges & { source: ModuleSourcePackage } {
  return {
    source: { type: PACKAGE_SOURCE_TYPE, package: packageName, version: range },
    optional: undefined,
  };
}
