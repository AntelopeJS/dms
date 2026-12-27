import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  DestroyModule,
  GetModuleInfo,
  ListModules,
  LoadModule,
  type ModuleDefinition,
  StopModule,
} from "@antelopejs/interface-core/modules";
import { removeFrontendModulesUnder } from "./internal/frontend/frontend-modules";
import type { StartDefinition } from "./declarations";
import type { ModuleSourceKind, RuntimeModule } from "./types";

const PACKAGE_SOURCE_TYPE = "package";
const PACKAGE_JSON = "package.json";
/**
 * Statuses of a module that still holds an instance. A destroyed one is back
 * to `loaded`: its code stays in the registry until the process restarts, but
 * it runs nothing.
 */
const LIVE_STATUSES = new Set(["constructed", "active"]);

interface PackageSource {
  type: string;
  package?: string;
  version?: string;
  /** A git source's repository URL. */
  remote?: string;
}

const GIT_SOURCE_TYPE = "git";
/** The hosts a git remote is named after, by a word of its host name. */
const GIT_HOSTS: ReadonlyArray<[word: string, kind: ModuleSourceKind]> = [
  ["github", "github"],
  ["gitlab", "gitlab"],
];
/** The host of `https://host/…`, `ssh://user@host/…` or `user@host:path`. */
const REMOTE_HOST = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)/i;

const PackageManifestSchema = z.object({
  name: z.string().optional().catch(undefined),
  version: z.string().optional().catch(undefined),
});

type PackageManifest = z.infer<typeof PackageManifestSchema>;

/** What the store loads: a catalog package, at a version range. */
export interface StoreModuleLoad extends StartDefinition {
  package: string;
  range: string;
}

/**
 * Where a source loads a module from: npm, a git host told by its remote
 * (GitHub, GitLab, or plain git when the host says neither), or a local
 * folder.
 */
export function sourceKindOf(source: PackageSource): ModuleSourceKind {
  if (source.type === PACKAGE_SOURCE_TYPE) return "npm";
  if (source.type !== GIT_SOURCE_TYPE) return "local";
  const host = REMOTE_HOST.exec(source.remote ?? "")?.[1]?.toLowerCase() ?? "";
  return GIT_HOSTS.find(([word]) => host.includes(word))?.[1] ?? "git";
}

export function isLive(module: RuntimeModule | undefined): boolean {
  return module !== undefined && LIVE_STATUSES.has(module.status);
}

/**
 * The manifest of the folder the module was loaded from, read from disk. A
 * missing or unparsable file reads as an empty manifest; a file that parses
 * to anything but an object throws, and the module is then left out.
 */
export async function loadedManifest(
  localPath: string,
): Promise<PackageManifest> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      await readFile(path.join(localPath, PACKAGE_JSON), "utf-8"),
    );
  } catch {
    return {};
  }
  return PackageManifestSchema.parse(parsed);
}

async function describeModule(
  moduleId: string,
): Promise<RuntimeModule | undefined> {
  try {
    const info = await GetModuleInfo(moduleId);
    const source: PackageSource = info.source;
    const isPackage = source.type === PACKAGE_SOURCE_TYPE;
    const manifest = await loadedManifest(info.localPath);
    return {
      id: moduleId,

      packageName: isPackage ? source.package : manifest.name,
      version: manifest.version,
      isPackageSource: isPackage,
      sourceKind: sourceKindOf(source),
      status: info.status,
      localPath: info.localPath,
      disabledExports: info.disabledExports,
    };
  } catch {
    return undefined;
  }
}

/**
 * The running module loaded from a local folder or git rather than npm whose
 * manifest names `packageName`: a developer's working copy of a catalog
 * module, which the store shows as running but leaves alone.
 */
export function findWorkingCopy(
  packageName: string,
  runtime: Iterable<RuntimeModule>,
): RuntimeModule | undefined {
  for (const module of runtime) {
    if (module.isPackageSource || module.packageName !== packageName) continue;
    if (isLive(module)) return module;
  }
  return undefined;
}

/**
 * The id of the runtime module installed from npm as `packageName`, whatever
 * its status, so a reinstall reuses it; `packageName` itself when there is
 * none. Local and git working copies of the package are never matched.
 */
export function packageRuntimeId(
  packageName: string,
  runtime: Iterable<RuntimeModule>,
): string {
  for (const module of runtime) {
    if (module.isPackageSource && module.packageName === packageName) {
      return module.id;
    }
  }
  return packageName;
}

/** Every module the runtime holds, by runtime id. */
export async function listRuntimeModules(): Promise<
  Map<string, RuntimeModule>
> {
  const described = await Promise.all(
    (await ListModules()).map((moduleId) => describeModule(moduleId)),
  );
  return new Map(
    described
      .filter((module): module is RuntimeModule => module !== undefined)
      .map((module) => [module.id, module]),
  );
}

/**
 * Downloads, constructs and starts `load` as module `moduleId`, the key of
 * its entry in antelope.config.ts, so the core loads it under the same id at
 * the next start. A module that fails half-way is destroyed again.
 */
export async function loadStoreModule(
  moduleId: string,
  load: StoreModuleLoad,
): Promise<void> {
  try {
    await LoadModule(
      moduleId,
      {
        source: {
          type: PACKAGE_SOURCE_TYPE,
          package: load.package,
          version: load.range,
        },
        config: load.config ?? {},
        connections: load.connections,
        exportPriority: load.exportPriority,
        disabledExports: load.disabledExports,
      },
      true,
    );
  } catch (error) {
    await unloadStoreModule(moduleId).catch(() => undefined);
    throw error;
  }
}

/**
 * Stops and destroys module `moduleId`, when the runtime holds it, and drops
 * its frontend layers.
 *
 * @returns The names of the dropped layers
 */
export async function unloadStoreModule(moduleId: string): Promise<string[]> {
  const module = await describeModule(moduleId);
  if (!module) return [];
  await StopModule(moduleId);
  await DestroyModule(moduleId);
  return removeFrontendModulesUnder(module.localPath);
}

/**
 * What `LoadModule` takes to run module `moduleId` again as it runs now, at
 * the version it runs rather than the newest one of its range. Undefined when
 * it does not run.
 */
export async function pinnedDefinition(
  moduleId: string,
): Promise<ModuleDefinition | undefined> {
  const module = await describeModule(moduleId);
  if (!module || !isLive(module)) return undefined;
  const { source, config, connections, exportPriority, disabledExports } =
    await GetModuleInfo(moduleId);
  return {
    source: { ...source, version: module.version ?? source.version },
    config,
    connections,
    exportPriority,
    disabledExports,
  };
}

export async function describeRuntimeModule(
  moduleId: string,
): Promise<RuntimeModule | undefined> {
  return describeModule(moduleId);
}
