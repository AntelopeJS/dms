import { Logging } from "@antelopejs/interface-core/logging";
import { GetModuleInfo, ListModules } from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  Notification,
  NotificationSubject,
  SystemCategory,
} from "@antelopejs/interface-dms/notifications";
import type { NotificationSubjectInfo } from "@antelopejs/interface-dms/notifications/types";
import { satisfies, validRange } from "semver";
import { runNpm } from "../store";
import { runInBatches } from "../utils/run-in-batches/index";

const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const NPM_VIEW_TIMEOUT_MS = 30_000;
/** Fewer than {@link runNpm} runs at once, so a check whose registry hangs leaves it turns for the Modules page. */
const LOOKUPS_AT_ONCE = 3;
const UPDATES_SUBJECT_ID = "updates";
const UPDATES_ICON = "i-ph-arrow-circle-up";
/** An update is a useful action, never an urgent one. */
const UPDATES_TONE = "primary";
const MESSAGE_PREFIX = "$dms.notifications.messages.module_updates";
const MODULE_LIST_SEPARATOR = ", ";
const PACKAGE_SOURCE_TYPE = "package";

type ModuleInfoSource = Awaited<ReturnType<typeof GetModuleInfo>>["source"];

type PackageModuleSource = ModuleInfoSource & {
  type: typeof PACKAGE_SOURCE_TYPE;
};

function isPackageSource(
  source: ModuleInfoSource,
): source is PackageModuleSource {
  return source.type === PACKAGE_SOURCE_TYPE;
}

export interface OutdatedModule {
  package: string;
  current: string;
  latest: string;
}

let updatesSubject: NotificationSubjectInfo | undefined;
let checkTimer: NodeJS.Timeout | undefined;
let watcherGeneration = 0;
let abortController: AbortController | undefined;
let pendingCheck: Promise<void> = Promise.resolve();

function ensureUpdatesSubject(): NotificationSubjectInfo {
  updatesSubject ??= NotificationSubject(UPDATES_SUBJECT_ID, {
    category: SystemCategory,
    labelKey: "dms.notifications.subjects.updates",
    descriptionKey: "dms.notifications.subjects.updates_desc",
    badgeKey: "dms.notifications.subjects.updates_badge",
    togglePermission: "default",
  });
  return updatesSubject;
}

export function isUpToDate(currentSpec: string, latest: string): boolean {
  if (currentSpec === latest) {
    return true;
  }
  const range = validRange(currentSpec);
  if (range === null) {
    return true;
  }
  return satisfies(latest, range);
}

export function formatModuleList(outdated: OutdatedModule[]): string {
  return outdated
    .map((module) => `${module.package} ${module.current} → ${module.latest}`)
    .join(MODULE_LIST_SEPARATOR);
}

async function listPackageModuleSources(): Promise<PackageModuleSource[]> {
  const moduleIds = await ListModules();
  const infos = await Promise.all(
    moduleIds.map((moduleId) => GetModuleInfo(moduleId)),
  );
  return infos.map((info) => info.source).filter(isPackageSource);
}

async function fetchLatestVersion(
  packageName: string | undefined,
  projectPath: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  if (packageName === undefined) return undefined;
  try {
    const stdout = await runNpm(["view", packageName, "version"], {
      cwd: projectPath,
      timeout: NPM_VIEW_TIMEOUT_MS,
      signal,
    });
    return stdout.trim().split("\n").pop()?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The modules of `sources` whose latest version npm answers their range
 * leaves out, in the order npm answered. A module npm cannot answer for is
 * left out. Once `signal` aborts, no lookup runs or waits.
 */
export async function findOutdatedModules(
  sources: PackageModuleSource[],
  projectPath: string,
  signal: AbortSignal,
): Promise<OutdatedModule[]> {
  const outdated: OutdatedModule[] = [];
  await runInBatches(sources, LOOKUPS_AT_ONCE, async (source) => {
    const latest = await fetchLatestVersion(
      source.package,
      projectPath,
      signal,
    );
    if (
      latest &&
      source.package !== undefined &&
      source.version !== undefined &&
      !isUpToDate(source.version, latest)
    ) {
      outdated.push({
        package: source.package,
        current: source.version,
        latest,
      });
    }
  });
  return outdated;
}

function canonicalModules(outdated: OutdatedModule[]): OutdatedModule[] {
  const modules = new Map(
    outdated.map((module) => [
      JSON.stringify([module.package, module.current, module.latest]),
      module,
    ]),
  );
  return [...modules.entries()]
    .sort(([left], [right]) => Number(left > right) - Number(left < right))
    .map(([, module]) => module);
}

/**
 * Delivers one durable notification per platform owner, who alone manages the
 * modules, and canonical module-version set.
 */
export async function notifyOutdatedModules(
  outdated: OutdatedModule[],
): Promise<void> {
  const modules = canonicalModules(outdated);
  const moduleList = formatModuleList(modules);
  const eventId = `dms:module-updates:${JSON.stringify(
    modules.map((module) => [module.package, module.current, module.latest]),
  )}`;
  const owners = await GetModel(UserModel).getOwners();
  if (owners.length === 0) {
    return;
  }
  await Notification()
    .icon(UPDATES_ICON)
    .title(`${MESSAGE_PREFIX}.${modules.length === 1 ? "title_one" : "title"}`)
    .description(`${MESSAGE_PREFIX}.description`)
    .subject(ensureUpdatesSubject())
    .tone(UPDATES_TONE)
    .params({ count: modules.length, modules: moduleList })
    .build()
    .toUsersIdempotently(
      owners.map((owner) => owner._id),
      eventId,
    );
}

async function runUpdateCheck(
  projectPath: string,
  generation: number,
  signal: AbortSignal,
): Promise<void> {
  const outdated = await findOutdatedModules(
    await listPackageModuleSources(),
    projectPath,
    signal,
  );
  if (outdated.length === 0 || generation !== watcherGeneration) {
    return;
  }
  await notifyOutdatedModules(outdated);
}

/**
 * Watches for available updates of the project's package-sourced Antelope
 * modules and surfaces them as DMS notifications. Development mode only: the
 * registry check relies on npm access and the notification proposes an action
 * (editing antelope.config.ts) that only makes sense on a dev machine.
 */
export async function startModuleUpdateWatcher(): Promise<void> {
  const runtime = await GetRuntimeInfo();
  if (!runtime.dev) {
    return;
  }
  ensureUpdatesSubject();
  const generation = ++watcherGeneration;
  const controller = new AbortController();
  abortController = controller;
  const check = () => {
    pendingCheck = pendingCheck
      .then(() =>
        runUpdateCheck(runtime.projectPath, generation, controller.signal),
      )
      .catch((error: unknown) =>
        Logging.Debug(`[DMS] Module update check failed: ${String(error)}`),
      );
  };
  check();
  checkTimer = setInterval(check, CHECK_INTERVAL_MS);
  checkTimer.unref();
}

/**
 * Invalidates and awaits any in-flight check so nothing touches the database
 * or realtime services during module teardown. Aborting the pending npm
 * lookups keeps the wait short.
 */
export async function stopModuleUpdateWatcher(): Promise<void> {
  watcherGeneration += 1;
  abortController?.abort();
  abortController = undefined;
  if (checkTimer) {
    clearInterval(checkTimer);
  }
  checkTimer = undefined;
  await pendingCheck;
}
