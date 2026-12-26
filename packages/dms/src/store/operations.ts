import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  LoadModule,
  type ModuleDeclarationChanges,
  type ModuleDefinition,
} from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { setStoreOperationRunning } from "./activity";
import { findCatalogEntry } from "./catalog";
import { signalModulesChanged } from "./changes";
import { isCompatible, installedInterfaceVersion } from "./compatibility";
import {
  hasDeclaration,
  listCatalogDeclarations,
  packageDeclaration,
  removeDeclaration,
  saveDeclaration,
  startDefinition,
} from "./declarations";
import {
  assertFrontendSupports,
  assertNoDependents,
  caretRange,
  installDependency,
  pickDependencies,
} from "./requirements";
import { ownValue } from "../utils/own-value";
import { INTERFACE_PACKAGE, latestRelease } from "./registry";
import {
  describeRuntimeModule,
  findWorkingCopy,
  isLive,
  listRuntimeModules,
  loadStoreModule,
  packageRuntimeId,
  pinnedDefinition,
  unloadStoreModule,
} from "./runtime";
import type {
  PackageRelease,
  StoreCatalogEntry,
  StoreDeclaration,
  StoreDependencyChoice,
  StoreOperation,
  StoreOperationKind,
  StoreOperationStep,
} from "./types";

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

/** Everything an operation needs, gathered before it runs. */
interface OperationContext {
  id: string;
  catalogEntry: StoreCatalogEntry;
  projectPath: string;
  /** The module's key in antelope.config.ts, existing or about to be. */
  key: string;
  /** The entry as it was before the operation. */
  declaration?: StoreDeclaration;
  /** The module as it ran before the operation, run again if it fails. */
  previous?: ModuleDefinition;
  /** Whether the operation started to load the module, undone on failure. */
  loadStarted: boolean;
  /** Modules the owner picked for the interfaces the release misses. */
  dependencies: StoreDependencyChoice[];
  /** Keys of the dependencies this operation loaded, undone on failure. */
  installedDependencies: string[];
}

/** What an operation may carry besides the module it acts on. */
export interface StoreOperationOptions {
  dependencies?: StoreDependencyChoice[];
}

type OperationRunner = (context: OperationContext) => Promise<void>;

let current: StoreOperation | undefined;
let queue: Promise<void> = Promise.resolve();
const errors = new Map<string, string>();
/**
 * Layers of a module the store took down, until the frontend stops serving
 * them: the listing waits on them to say the interface is up to date.
 */
const removedLayers = new Map<string, string[]>();

export function currentOperation(): StoreOperation | undefined {
  return current;
}

export function storeError(id: string): string | undefined {
  return errors.get(id);
}

export function removedLayerNames(id: string): string[] {
  return removedLayers.get(id) ?? [];
}

function setCurrent(operation: StoreOperation | undefined): void {
  current = operation;
  setStoreOperationRunning(operation !== undefined);
}

function setStep(step: StoreOperationStep): void {
  if (current) current.step = step;
}

function describeError(cause: unknown): string {
  if (cause instanceof AggregateError && cause.errors.length > 0) {
    return cause.errors.map(describeError).join("; ");
  }
  return cause instanceof Error ? cause.message : String(cause);
}

/** Loads the module at `range`, with the rest of what its entry gives a start. */
async function load(context: OperationContext, range: string): Promise<void> {
  setStep("load");
  const entry = context.declaration
    ? await startDefinition(context.key)
    : undefined;
  context.loadStarted = true;
  await loadStoreModule(context.key, {
    ...entry,
    package: context.catalogEntry.package,
    range,
  });
  removedLayers.delete(context.id);
}

async function takeDown(context: OperationContext): Promise<void> {
  const removed = await unloadStoreModule(context.key);
  if (removed.length > 0) removedLayers.set(context.id, removed);
}

async function unload(context: OperationContext): Promise<void> {
  setStep("unload");
  await takeDown(context);
}

async function save(
  context: OperationContext,
  changes: ModuleDeclarationChanges,
): Promise<void> {
  setStep("save");
  await saveDeclaration(context.key, changes);
}

/**
 * The range an install or an update writes: a caret on the latest release,
 * refused when it needs another `@antelopejs/interface-dms` than the one
 * installed, as the runtime would refuse to load it.
 */
async function resolveTargetRelease(
  context: OperationContext,
): Promise<PackageRelease> {
  setStep("resolve");
  const { package: packageName } = context.catalogEntry;
  const release = await latestRelease(
    packageName,
    context.projectPath,
    "fresh",
  );
  if (!release) {
    throw new Error(
      `The npm registry has no release of ${packageName} this platform can read`,
    );
  }
  const interfaceVersion = installedInterfaceVersion();
  if (!isCompatible(release, interfaceVersion)) {
    throw new Error(
      `${packageName}@${release.version} needs ${INTERFACE_PACKAGE} ${release.interfaceRange}, this platform runs ${interfaceVersion}`,
    );
  }
  if (current) current.targetVersion = release.version;
  await assertFrontendSupports(context, release);
  return release;
}

async function installDependencies(
  context: OperationContext,
  release: PackageRelease,
): Promise<void> {
  const label = `${context.catalogEntry.package}@${release.version}`;
  const picked = await pickDependencies(context, release, label);
  if (picked.size === 0) return;
  setStep("dependencies");
  for (const [interfacePackage, choice] of picked) {
    await installDependency(context, interfacePackage, choice);
  }
}

function declarationFor(context: OperationContext, range: string) {
  return packageDeclaration(context.catalogEntry.package, range);
}

/**
 * Loads the module first and writes it to antelope.config.ts once it runs:
 * the file only ever names a module that loaded.
 */
async function runInstall(context: OperationContext): Promise<void> {
  const release = await resolveTargetRelease(context);
  await installDependencies(context, release);
  const range = caretRange(release);
  await load(context, range);
  await save(context, declarationFor(context, range));
}

async function runUpdate(context: OperationContext): Promise<void> {
  const declaration = requireDeclaration(context);
  const release = await resolveTargetRelease(context);
  await pickDependencies(
    context,
    release,
    `${context.catalogEntry.package}@${release.version}`,
  );
  const range = caretRange(release);
  await unload(context);
  if (!declaration.disabled) await load(context, range);
  await save(context, declarationFor(context, range));
}

async function runEnable(context: OperationContext): Promise<void> {
  const declaration = requireDeclaration(context);
  await load(context, declaration.range);
  await save(context, { disabled: undefined });
}

async function runDisable(context: OperationContext): Promise<void> {
  await unload(context);
  await save(context, { disabled: true });
}

async function runUninstall(context: OperationContext): Promise<void> {
  await unload(context);
  setStep("save");
  await removeDeclaration(context.key);
}

/** Brings the runtime in line with antelope.config.ts for one module. */
async function runApply(context: OperationContext): Promise<void> {
  const declaration = requireDeclaration(context);
  const live = isLive(await describeRuntimeModule(context.key));
  if (!declaration.disabled && !live) {
    await load(context, declaration.range);
  }
  if (declaration.disabled && live) await unload(context);
}

function requireDeclaration(context: OperationContext): StoreDeclaration {
  if (!context.declaration) {
    throw new Error(
      `${context.catalogEntry.package} is not in antelope.config.ts`,
    );
  }
  return context.declaration;
}

const RUNNERS: Record<StoreOperationKind, OperationRunner> = {
  install: runInstall,
  update: runUpdate,
  enable: runEnable,
  disable: runDisable,
  uninstall: runUninstall,
  apply: runApply,
};

/** Which state of the config entry each operation starts from. */
const PRECONDITIONS: Record<
  StoreOperationKind,
  (entry: StoreDeclaration | undefined) => boolean
> = {
  install: (entry) => entry === undefined,
  update: (entry) => entry !== undefined,
  enable: (entry) => entry?.disabled === true,
  disable: (entry) => entry?.disabled === false,
  uninstall: (entry) => entry !== undefined,
  apply: (entry) => entry !== undefined,
};

/**
 * Leaves the platform as the operation found it: what it loaded is taken down,
 * and the module runs again as it did when it ran before. Its config entry
 * needs nothing: an operation writes it last, so one that failed did not.
 */
async function rollback(context: OperationContext): Promise<void> {
  await rollbackModule(context);
  for (const key of [...context.installedDependencies].reverse()) {
    await unloadStoreModule(key);
    if (await hasDeclaration(key)) await removeDeclaration(key);
  }
}

async function rollbackModule(context: OperationContext): Promise<void> {
  if (context.loadStarted) await takeDown(context);
  if (!context.previous) return;
  if (isLive(await describeRuntimeModule(context.key))) return;
  await LoadModule(context.key, context.previous, true);
  removedLayers.delete(context.id);
}

async function execute(
  kind: StoreOperationKind,
  context: OperationContext,
): Promise<void> {
  try {
    await ownValue(RUNNERS, kind)?.(context);
    errors.delete(context.id);
  } catch (error) {
    const message = describeError(error);
    Logging.Error(`[DMS] Module store: ${kind} ${context.id} failed`, error);
    errors.set(context.id, message);
    await rollback(context).catch((rollbackError: unknown) =>
      Logging.Error(
        `[DMS] Module store: rolling back ${context.id} failed`,
        rollbackError,
      ),
    );
  }
}

/** Operations that take a running module down. */
const TAKES_DOWN = new Set<StoreOperationKind>(["disable", "uninstall"]);

async function prepareContext(
  kind: StoreOperationKind,
  id: string,
  options: StoreOperationOptions,
): Promise<OperationContext> {
  const catalogEntry = await findCatalogEntry(id);
  assert(catalogEntry, HTTP_NOT_FOUND, "error.store_module_unknown");
  const { projectPath } = await GetRuntimeInfo();
  const declaration = (await listCatalogDeclarations([catalogEntry])).get(id);
  assert(
    ownValue(PRECONDITIONS, kind)?.(declaration),
    HTTP_CONFLICT,
    "error.store_invalid_state",
  );

  let key = declaration?.key ?? catalogEntry.package;
  if (!declaration) {
    const runtime = await listRuntimeModules();
    assert(
      !findWorkingCopy(catalogEntry.package, runtime.values()),
      HTTP_CONFLICT,
      "error.store_working_copy",
    );
    key = packageRuntimeId(catalogEntry.package, runtime.values());
  }
  const context: OperationContext = {
    id,
    catalogEntry,
    projectPath,
    key,
    declaration,
    previous: await pinnedDefinition(key),
    loadStarted: false,
    dependencies: options.dependencies ?? [],
    installedDependencies: [],
  };
  if (TAKES_DOWN.has(kind)) await assertNoDependents(context);
  return context;
}

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Makes `kind` on `moduleId` the store's one running operation; refuses while another runs. */
function claim(kind: StoreOperationKind, moduleId: string): void {
  assert(!current, HTTP_CONFLICT, "error.store_busy");
  setCurrent({ moduleId, kind, step: "resolve", startedAt: Date.now() });
}

/** What {@link runStoreWork} answers: the work's value, or the operation that kept it from running. */
export type StoreWorkResult<T> =
  | { ran: true; value: T }
  | { ran: false; busy: StoreOperation };

/**
 * Runs `work` as the store's one operation, `kind` on `moduleId`, in the
 * queue the store's operations run in: while it runs the listing reports the
 * store busy and the Modules page and the module store card refuse another
 * operation, as they do for one of their own, and when it ends, whether it
 * fails or not, the mockups are told to read their modules again. Where the
 * store refuses a request made while an operation runs, this answers the
 * running one without running `work`. `work` may move the operation to the
 * module it is installing now.
 */
export async function runStoreWork<T>(
  kind: StoreOperationKind,
  moduleId: string,
  work: (focus: (moduleId: string) => void) => Promise<T>,
): Promise<StoreWorkResult<T>> {
  if (current) return { ran: false, busy: current };
  claim(kind, moduleId);
  const value = await enqueue(async () => {
    try {
      return await work((id) => {
        if (current) current.moduleId = id;
      });
    } finally {
      setCurrent(undefined);
      signalModulesChanged();
    }
  });
  return { ran: true, value };
}

/**
 * Starts `kind` on module `id` and returns once it is accepted: the work runs
 * in the background and the listing shows its progress. One operation runs at
 * a time; a request made while one runs is refused, not queued, so an owner
 * never sees a click take effect minutes later.
 */
export async function startStoreOperation(
  kind: StoreOperationKind,
  id: string,
  options: StoreOperationOptions = {},
): Promise<void> {
  const { dev } = await GetRuntimeInfo();
  assert(dev, HTTP_FORBIDDEN, "error.store_disabled");
  claim(kind, id);
  try {
    const context = await prepareContext(kind, id, options);
    void enqueue(() =>
      execute(kind, context).finally(() => {
        setCurrent(undefined);
        signalModulesChanged();
      }),
    ).catch((error: unknown) =>
      Logging.Error(`[DMS] Module store: ${kind} ${id} failed`, error),
    );
  } catch (error) {
    setCurrent(undefined);
    throw error;
  }
}
