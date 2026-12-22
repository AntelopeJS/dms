import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { satisfies, valid, validRange } from "semver";
import { frontendModuleNamesUnder } from "./internal/frontend/frontend-modules";
import {
  type FrontendAcknowledgement,
  getFrontendAcknowledgement,
} from "./internal/frontend/frontend-ready";
import type { Freshness } from "./cache";
import {
  CATALOG_I18N_PREFIX,
  describeCatalog,
  loadStoreCatalog,
} from "./catalog";
import { installedInterfaceVersion, isCompatible } from "./compatibility";
import { listCatalogDeclarations } from "./declarations";
import {
  frontendRequirement,
  releaseFrontendRange,
  type RunningFrontend,
  runningFrontend,
} from "./frontend-compatibility";
import {
  findDependents,
  findMissingInterfaces,
  implementedInterfaces,
} from "./interfaces";
import { currentOperation, removedLayerNames, storeError } from "./operations";
import { latestRelease } from "./registry";
import { findWorkingCopy, isLive, listRuntimeModules } from "./runtime";
import type {
  DescribedCatalogEntry,
  PackageRelease,
  RuntimeModule,
  FrontendRequirement,
  MissingInterface,
  StoreCatalogEntry,
  StoreDeclaration,
  StoreFrontendState,
  StoreInstallation,
  StoreInstallations,
  StoreListing,
  StoreListingEntry,
  StoreModuleState,
  StoreOperation,
} from "./types";

/**
 * The listing shows an expired registry answer while it refreshes, so a render
 * after the cache expires does not wait for npm. Install and update read
 * current answers.
 */
const LISTING_FRESHNESS: Freshness = "stale";

interface InstallationSources {
  catalogEntry: StoreCatalogEntry;
  declaration: StoreDeclaration | undefined;
  /** The developer's working copy that runs it, when nothing declares it from npm. */
  workingCopy: RuntimeModule | undefined;
  runtime: ReadonlyMap<string, RuntimeModule>;
  operationAtRead: StoreOperation | undefined;
}

/** What one listing entry is computed from. */
interface EntrySources extends InstallationSources {
  catalogEntry: DescribedCatalogEntry;
  release: PackageRelease | undefined;
  interfaceVersion: string;
  acknowledgement: FrontendAcknowledgement | undefined;
}

/** What the listing knows of the platform as a whole. */
interface PlatformState {
  projectPath: string;
  live: RuntimeModule[];
  implemented: ReadonlySet<string>;
  frontend: RunningFrontend | undefined;
}

/** What an entry needs before it can be installed, updated or taken down. */
interface EntryRequirements {
  frontendRange?: string;
  frontendRequirement?: FrontendRequirement;
  missingInterfaces: MissingInterface[];
  dependents: string[];
  usedByProject: boolean;
}

interface DeclarationsRead {
  declarations: Map<string, StoreDeclaration>;
  error?: string;
}

interface InstallationsRead {
  sources: InstallationSources[];
  runtime: ReadonlyMap<string, RuntimeModule>;
  operationAtRead: StoreOperation | undefined;
  error?: string;
}

function runtimeModule(
  sources: InstallationSources,
): RuntimeModule | undefined {
  const key = sources.declaration?.key;
  return key === undefined ? sources.workingCopy : sources.runtime.get(key);
}

function operationOn(sources: InstallationSources): StoreOperation | undefined {
  return [currentOperation(), sources.operationAtRead].find(
    (operation) => operation?.moduleId === sources.catalogEntry.id,
  );
}

function resolveState(sources: InstallationSources): StoreModuleState {
  const { id } = sources.catalogEntry;
  if (operationOn(sources)) return "busy";
  if (storeError(id)) return "error";
  const { declaration } = sources;
  if (!declaration) return sources.workingCopy ? "active" : "available";
  const live = isLive(runtimeModule(sources));
  if (!declaration.disabled) return live ? "active" : "pending";
  return live ? "pending" : "disabled";
}

function installationOf(sources: InstallationSources): StoreInstallation {
  return {
    id: sources.catalogEntry.id,
    state: resolveState(sources),
    installedVersion:
      runtimeModule(sources)?.version ?? sources.declaration?.range,
  };
}

/**
 * Whether the running frontend serves what the module now asks for: its
 * layers once it runs, none of them once the store took it down.
 */
function resolveFrontend(sources: EntrySources): StoreFrontendState {
  const { id } = sources.catalogEntry;
  const module = runtimeModule(sources);
  const live = isLive(module) && module !== undefined;
  const layers = live
    ? frontendModuleNamesUnder(module.localPath)
    : removedLayerNames(id);
  if (layers.length === 0) return "none";
  const served = sources.acknowledgement?.modules;
  if (!served) return "unknown";
  const isSynced = live
    ? layers.every((name) => served.has(name))
    : layers.every((name) => !served.has(name));
  return isSynced ? "synced" : "pending";
}

/**
 * Whether the latest release falls outside the declared range: within it,
 * the next start picks it up by itself; outside, the range has to move.
 */
function isRangeBehind(
  latest: string | undefined,
  range: string | undefined,
): boolean {
  if (!latest || !range || !valid(latest)) return false;
  const declared = validRange(range);
  return declared !== null && !satisfies(latest, declared);
}

/**
 * The release the next install or update would load: the latest one, when
 * the module is not declared or its range has fallen behind.
 */
function pendingRelease(sources: EntrySources): PackageRelease | undefined {
  const { release, declaration } = sources;
  if (!release || sources.workingCopy) return undefined;
  if (!declaration) return release;
  return isRangeBehind(release.version, declaration.range)
    ? release
    : undefined;
}

async function checkFrontend(
  sources: EntrySources,
  release: PackageRelease,
  platform: PlatformState,
): Promise<Pick<EntryRequirements, "frontendRange" | "frontendRequirement">> {
  const range = await releaseFrontendRange(
    sources.catalogEntry.package,
    release.version,
    platform.projectPath,
    LISTING_FRESHNESS,
  );
  if (!range) return {};
  const requirement = platform.frontend
    ? await frontendRequirement({
        range,
        running: platform.frontend.version,
        projectPath: platform.projectPath,
        replacedFolder: runtimeModule(sources)?.localPath,
        freshness: LISTING_FRESHNESS,
      })
    : undefined;
  return { frontendRange: range, frontendRequirement: requirement };
}

/**
 * What keeps a declared module that does not run from starting: the core
 * refuses it while an interface it needs has no implementation.
 */
async function stalledOn(
  sources: EntrySources,
  platform: PlatformState,
): Promise<MissingInterface[]> {
  const { declaration, release } = sources;
  if (!declaration || declaration.disabled || !release) return [];
  if (isLive(runtimeModule(sources))) return [];
  return findMissingInterfaces(
    release,
    platform.implemented,
    platform.projectPath,
    LISTING_FRESHNESS,
  );
}

async function inspectRequirements(
  sources: EntrySources,
  platform: PlatformState,
): Promise<EntryRequirements> {
  const module = runtimeModule(sources);
  const { modules: dependents, usedByProject } =
    module && isLive(module)
      ? await findDependents(module, platform.live, platform.projectPath)
      : { modules: [], usedByProject: false };
  const release = pendingRelease(sources);
  if (!release) {
    return {
      missingInterfaces: await stalledOn(sources, platform),
      dependents,
      usedByProject,
    };
  }
  const [frontend, missingInterfaces] = await Promise.all([
    checkFrontend(sources, release, platform),
    findMissingInterfaces(
      release,
      platform.implemented,
      platform.projectPath,
      LISTING_FRESHNESS,
    ),
  ]);
  return { ...frontend, missingInterfaces, dependents, usedByProject };
}

function buildEntry(
  sources: EntrySources,
  requirements: EntryRequirements,
): StoreListingEntry {
  const { catalogEntry, release, declaration } = sources;
  const { id } = catalogEntry;
  const compatible =
    !release || isCompatible(release, sources.interfaceVersion);
  const operation = operationOn(sources);
  return {
    ...catalogEntry,
    title: `${CATALOG_I18N_PREFIX}.${id}.title`,
    description:
      catalogEntry.description ?? `${CATALOG_I18N_PREFIX}.${id}.description`,
    ...installationOf(sources),
    source: sources.workingCopy?.sourceKind ?? "npm",
    isWorkingCopy: sources.workingCopy ? true : undefined,
    declaredRange: declaration?.range,
    latestVersion: release?.version,
    updateAvailable: isRangeBehind(release?.version, declaration?.range),
    compatible,
    requiredInterfaceRange: compatible ? undefined : release?.interfaceRange,
    error: storeError(id),
    operation: operation && { ...operation },
    frontend: resolveFrontend(sources),
    ...requirements,
  };
}

async function readPlatformState(
  projectPath: string,
  runtime: ReadonlyMap<string, RuntimeModule>,
): Promise<PlatformState> {
  const live = [...runtime.values()].filter((module) => isLive(module));
  return {
    projectPath,
    live,
    implemented: await implementedInterfaces(live),
    frontend: runningFrontend(projectPath),
  };
}

async function readDeclarationsSafely(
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

async function readInstallations(
  catalog: readonly StoreCatalogEntry[],
): Promise<InstallationsRead> {
  const running = currentOperation();
  const operationAtRead = running && { ...running };
  const [{ declarations, error }, runtime] = await Promise.all([
    readDeclarationsSafely(catalog),
    listRuntimeModules(),
  ]);
  const sources = catalog.map((catalogEntry) => {
    const declaration = declarations.get(catalogEntry.id);
    return {
      catalogEntry,
      declaration,
      workingCopy: declaration
        ? undefined
        : findWorkingCopy(catalogEntry.package, runtime.values()),
      runtime,
      operationAtRead,
    };
  });
  return { sources, runtime, operationAtRead, error };
}

/**
 * The state of every catalog module, as the store listing gives it, read from
 * antelope.config.ts and the runtime alone: it never waits for npm.
 */
export async function buildStoreInstallations(): Promise<StoreInstallations> {
  const { sources } = await readInstallations(await loadStoreCatalog());
  return { modules: sources.map(installationOf) };
}

/**
 * The store listing: every catalog module with what antelope.config.ts, the
 * runtime, the registry and the frontend say about it.
 */
export async function buildStoreListing(): Promise<StoreListing> {
  const { projectPath, dev } = await GetRuntimeInfo();
  const catalog = await loadStoreCatalog();
  const [read, described, releases] = await Promise.all([
    readInstallations(catalog),
    describeCatalog(catalog, projectPath, LISTING_FRESHNESS),
    Promise.all(
      catalog.map((entry) =>
        latestRelease(entry.package, projectPath, LISTING_FRESHNESS),
      ),
    ),
  ]);
  const interfaceVersion = installedInterfaceVersion();
  const acknowledgement = getFrontendAcknowledgement();
  const platform = await readPlatformState(projectPath, read.runtime);
  const sources = read.sources.map((installation, index) => ({
    ...installation,
    catalogEntry: described[index],
    release: releases[index],
    interfaceVersion,
    acknowledgement,
  }));
  const requirements = await Promise.all(
    sources.map((entry) => inspectRequirements(entry, platform)),
  );
  return {
    enabled: dev && !read.error,
    modules: sources.map((entry, index) =>
      buildEntry(entry, requirements[index]),
    ),
    busy: (currentOperation() ?? read.operationAtRead) !== undefined,
    interfaceVersion,
    dev,
    configError: read.error,
    frontendVersion: platform.frontend?.version,
    frontendVersionSource: platform.frontend?.source,
  };
}
