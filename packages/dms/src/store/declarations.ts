import type { ModuleSourcePackage } from "@antelopejs/interface-core/config";
import {
  ListModuleDeclarations,
  RemoveModuleDeclaration,
  SaveModuleDeclaration,
} from "@antelopejs/interface-core/modules";
import type {
  ModuleDeclaration,
  ModuleDeclarationChanges,
} from "@antelopejs/interface-core/modules";
import type { StoreCatalogEntry, StoreDeclaration } from "./types";

const PACKAGE_SOURCE_TYPE = "package" as const;

interface PackageSource {
  type: string;
  package?: string;
  version?: string;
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
