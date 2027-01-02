import { readdir } from "node:fs/promises";
import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import type { PageReader } from "./built-relation";
import { recordDrawingChanges } from "./drawing-changes";
import { defaultMockupsDir } from "./files";
import type { LivePages } from "./live-page";
import { MOCKUP_API } from "./fixtures";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  type MockupIssue,
  type MockupName,
  parseMockupName,
} from "./model";
import { registerMockupPage } from "./page";
import {
  closeMockupStreams,
  createMockupEngine,
  type MockupEngine,
  registerMockupRoutes,
} from "./routes";
import { MockupStore } from "./store";

export * from "./annotation-requests";
export * from "./annotations";
export * from "./annotations-import";
export * from "./annotation-replies";
export * from "./apply-notes";
export * from "./apply-plan";
export * from "./apply-to-page";
export * from "./build-run";
export * from "./built-by";
export {
  cardImages,
  deleteCapture,
  readCapture,
  writeCapture,
} from "./capture";
export * from "./compile";
export * from "./component-samples";
export * from "./composition-history";
export * from "./compositions";
export * from "./convert-component";
export * from "./definitions-watch";
export * from "./design-history";
export * from "./design-import";
export * from "./design-routes";
export * from "./design-systems";
export * from "./dms-version";
export * from "./drawing-changes";
export * from "./drawing-state";
export * from "./example";
export * from "./compile-modules";
export * from "./built-relation";
export * from "./built-sync";
export * from "./extensions";
export * from "./parse-spec";
export * from "./create";
export { CreatedWatcher } from "./created-watch";
export * from "./files";
export * from "./fixtures";
export * from "./from-page";
export * from "./from-page-sketch";
export * from "./history";
export * from "./history-changes";
export { diffJson } from "./history-diff";
export { forgetHistory } from "./history-legacy";
export { HISTORY_FOLDER, historyDirectory } from "./history-lineage";
export * from "./history-sent";
export * from "./history-store";
export * from "./history-views";
export * from "./json-patch";
export * from "./json-schema";
export * from "./manage";
export * from "./live-page";
export * from "./model";
export * from "./page-links";
export * from "./page-states";
export * from "./module-component";
export * from "./module-components";
export * from "./module-context";
export * from "./module-install";
export * from "./module-states";
export * from "./owner-controller";
export * from "./page-captures";
export * from "./places";
export * from "./presence";
export * from "./presence-board";
export * from "./questions";
export * from "./questions-file";
export * from "./references";
export * from "./refusals";
export * from "./routes";
export type { StagingConnection } from "./staging-connect";
export * from "./sample-rows";
export * from "./sketch-link";
export * from "./seed-pages";
export * from "./source";
export * from "./state-patch";
export * from "./store";
export { MISSING_SPEC } from "./store-entry";
export * from "./table-title";
export * from "./ui-rules";
export * from "./warning-text";

let engine: MockupEngine | undefined;

/** The test-harness switch, read once when the engine starts: set to `1`, neither a `mockup_write_spec` save nor opening in the Studio adds the built pages, so an end-to-end journey's mockup keeps its own pages. */
const SKIP_BUILT_PAGES_ENV = "DMS_MOCKUP_SKIP_BUILT_PAGES";
const SKIP_BUILT_PAGES_ENABLED = "1";

/**
 * Serves the mockups of `mockupsDir` (`<project root>/mockups` by default):
 * the `/api/mockup` routes and the `/studio` page. Development only.
 */
export function startMockupEngine(
  mockupsDir = defaultMockupsDir(),
  livePages?: PageReader,
): void {
  if (engine) return;
  engine = createMockupEngine(
    new MockupStore(mockupsDir, livePages),
    undefined,
    undefined,
    undefined,
    {
      skipBuiltPages:
        process.env[SKIP_BUILT_PAGES_ENV] === SKIP_BUILT_PAGES_ENABLED,
    },
  );
  registerMockupRoutes(engine);
  registerMockupPage();
  stopDrawingChanges = recordDrawingChanges(mockupsDir);
}

let stopDrawingChanges: (() => void) | undefined;

/**
 * Watches every mockup of the running engine as a viewer of it does, so a
 * change of its spec on disk is recorded as a version as soon as it settles,
 * whether or not a Studio tab shows it, and each mockup created later too.
 * Answers what stops it; nothing to stop while the engine does not run.
 */
export async function watchEveryMockup(): Promise<() => void> {
  const store = engine?.store;
  if (!store) return () => undefined;
  const stops = new Map<MockupName, () => void>();
  const watch = async (name: MockupName) => {
    if (stops.has(name)) return;
    const stop = await store.subscribe(name, () => undefined);
    if (stop) stops.set(name, stop);
  };
  const stopCreated = await store.subscribeCreated(({ name }) => {
    watch(name).catch(() => undefined);
  });
  const entries = await readdir(store.mockupsDir).catch(() => []);
  for (const name of entries.flatMap((entry) => parseMockupName(entry) ?? [])) {
    await watch(name).catch(() => undefined);
  }
  return () => {
    stopCreated();
    for (const stop of stops.values()) stop();
    stops.clear();
  };
}

export function mockupEngineRunning(): boolean {
  return engine !== undefined;
}

/** The built pages the running engine adds to the mockups; undefined while it does not run or adds none. */
export function mockupBuiltPages(): LivePages | undefined {
  return engine?.builtPages;
}

/** What the running engine reads of the built pages; undefined while it does not run or the builder is off. */
export function mockupBuildReader(): PageReader | undefined {
  return engine?.store.buildReader;
}

/**
 * The issues that refuse writing `next` over the `current` spec of `name`
 * because a viewer of the running engine holds a block it changes or removes,
 * as `PUT /spec` refuses it: each at the block's path, naming the holder.
 * None while the engine does not run. Ask it inside the spec lock of `name`,
 * for a write made outside the engine's routes.
 */
export function mockupLockRefusals(
  name: MockupName,
  current: JsonObject,
  next: Json,
): MockupIssue[] {
  return engine && isJsonObject(next)
    ? engine.presence.refusals(name, undefined, current, next)
    : [];
}

/** Ends the viewers' open event streams; the engine keeps running. */
export function endMockupStreams(): void {
  if (engine) closeMockupStreams(engine);
}

/**
 * Ends the event streams and stops watching. The routes stay registered: a
 * new subscriber watches again.
 */
export function stopMockupEngine(): void {
  endMockupStreams();
  engine?.store.close();
}

/**
 * Stops the engine for good: it ends as {@link stopMockupEngine} stops it,
 * its `/api/mockup` routes go, and {@link mockupEngineRunning} answers false
 * until the next {@link startMockupEngine}.
 */
export function endMockupEngine(): void {
  stopMockupEngine();
  stopDrawingChanges?.();
  stopDrawingChanges = undefined;
  engine = undefined;
  for (const route of getRegisteredRoutes()) {
    if (route.location.startsWith(MOCKUP_API)) {
      UnregisterRoute(Number(route.id));
    }
  }
}
