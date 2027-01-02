import { readdir } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  clearDrawings,
  type IdentifiedVersion,
  type JsonObject,
  type MockupDrawing,
  type MockupName,
  type MockupView,
  onVersionWritten,
  parseMockupName,
  type PictureDigest,
  readIdentifiedVersions,
  setDrawing,
  versionDigest,
  type ViewPicture,
  viewSchema,
} from "../../mockup";
import { onModulesChanged } from "../../store";
import { NoBrowserError } from "../page-verify/browser";
import type { Page } from "../page-verify/playwright";
import { studioUrl } from "../page-verify/studio-frame";
import {
  type CaptureBrowser,
  type CaptureRequest,
  ownerBrowser,
} from "./capture";
import { drawnWith, isUnchanged, planCapture } from "./index";
import { pageKeys, type ServedProject, servesAsRead } from "./page-keys";
import { drawPictures, type PictureStore } from "./pictures";

/** How long a mockup's history stays unwritten before its versions are drawn: an AI run writes in bursts, and each write may still change the newest version. */
const SETTLE_MS = 15_000;
/** How long the viewer may take to load the version it is asked to draw, with its design. */
const VERSION_TIMEOUT_MS = 60_000;
/** How many pages the background draws at once: one, so the dev server and the machine keep their other cores, and an export, which draws with more, is never waited on. */
const BACKGROUND_TABS = 1;
/** Why a pass stops when the version it draws is written: what it drew of that version may show the new content. */
const WRITTEN = "the version drawn was written";

/** What the viewer at `?version=` offers the drawing, once that version and its design are in place (`useVersionDrawing`). */
interface ViewerDrawing {
  version: number;
  view: (input: {
    drawn: string[];
    pictures: Record<string, ViewPicture>;
  }) => Promise<JsonObject>;
}

declare global {
  interface Window {
    /** What the viewer offers the drawing of a version, as {@link ViewerDrawing} says. */
    dmsVersionDrawing?: ViewerDrawing;
  }
}

/**
 * The versions of `versions` to draw for a staging, newest first: each from
 * the first one a view was drawn of, or the newest when none was, whose view
 * is missing or was drawn from another content. An older version was made
 * before the Studio drew versions, and keeps no picture.
 */
export function pendingVersions(
  versions: readonly IdentifiedVersion[],
  views: ReadonlyMap<number, MockupView>,
): IdentifiedVersion[] {
  const first = versions.findIndex(({ id }) => views.has(id));
  const from = first === -1 ? versions.length - 1 : first;
  return versions
    .slice(Math.max(from, 0))
    .filter(
      ({ id, version }) => views.get(id)?.content !== versionDigest(version),
    )
    .reverse();
}

/** The version of `versions` to draw without a staging: the newest, when its view is missing or was drawn from another content. An export draws no other. */
function newestPending(
  versions: readonly IdentifiedVersion[],
  views: ReadonlyMap<number, MockupView>,
): IdentifiedVersion[] {
  const newest = versions.at(-1);
  return newest &&
    views.get(newest.id)?.content !== versionDigest(newest.version)
    ? [newest]
    : [];
}

/** The viewer of `page` once it shows `version` with its design, drawing nothing before. */
async function viewerAt(page: Page, version: number): Promise<void> {
  await page.waitForFunction(
    (asked) => window.dmsVersionDrawing?.version === asked,
    version,
    { timeout: VERSION_TIMEOUT_MS },
  );
}

/** What a draw of one version needs: where its pictures go, the mockup, the dashboard, what stops it, the browser it draws in, and where the input key of each of its pages is added. */
interface VersionDraw {
  store: PictureStore;
  name: MockupName;
  origin: string;
  signal: AbortSignal;
  open: (origin: string) => Promise<CaptureBrowser>;
  needed: Set<PictureDigest>;
}

/**
 * Draws the version `id` of the mockup in the viewer as it is now, at
 * `?version=`: each of its pages and states whose input key has no picture
 * in the store yet, as the customer file draws them, each kept as soon as it
 * is drawn, then the view the customer file's own code makes of them in that
 * viewer, written whole. Call it once a write of that version stops the
 * draw, as the version is read then. Rejects once `signal` aborts, when a
 * page or state has no picture, when the version shows another number or
 * content by the end, as a merge of another branch's history can make it, or
 * when the project serves something else by then: no view is kept then. No
 * later drawing reuses what it drew once the version was written as it drew,
 * shows another content, or the project changed.
 */
async function drawVersion(
  { store, name, origin, signal, open, needed }: VersionDraw,
  id: number,
): Promise<void> {
  const entry = (await readIdentifiedVersions(store.mockupsDir, name)).find(
    (version) => version.id === id,
  );
  if (!entry) throw new Error("the version left the history");
  const { version } = entry;
  const { capture, screens, keys, served } = await planVersion(
    { store, name, origin },
    version,
  );
  for (const key of keys.values()) needed.add(key);
  const drawnKeys: PictureDigest[] = [];
  try {
    const drawn = await drawPictures(
      {
        store,
        request: {
          ...capture,
          name,
          version: version.seq,
          tabs: BACKGROUND_TABS,
        },
        keys,
        drawnKeys,
        isServedAsKeyed: () => servesAsRead(served),
        control: { onDrawn: () => undefined, signal },
        open,
      },
      async (context, pictures) => {
        const page = await context.newPage();
        try {
          await page.goto(
            studioUrl({
              name,
              page: capture.pages[0]?.id ?? "",
              origin,
              version: version.seq,
              ...(capture.saasTenant !== undefined && {
                tenant: capture.saasTenant,
              }),
            }),
            { waitUntil: "load" },
          );
          await viewerAt(page, version.seq);
          return await page.evaluate(
            async (input) => {
              const drawing = window.dmsVersionDrawing;
              if (!drawing) throw new Error("the viewer left the version");
              return drawing.view(input);
            },
            { drawn: screens, pictures: Object.fromEntries(pictures) },
          );
        } finally {
          await page.close().catch(() => undefined);
        }
      },
    );
    signal.throwIfAborted();
    const { pictures } = drawn;
    const undrawn = capture.pages.filter((target) => !pictures.has(target.id));
    if (undrawn.length > 0) {
      throw new Error(
        `${undrawn.map((target) => target.id).join(", ")} not drawn`,
      );
    }
    if (!(await isUnchanged(store.mockupsDir, name, entry))) {
      throw new Error(
        "the version changed its number or content as it was drawn",
      );
    }
    if (!(await servesAsRead(served))) {
      throw new Error("what the project serves changed as it was drawn");
    }
    const read = viewSchema.safeParse({
      ...drawn.result,
      id,
      content: versionDigest(version),
      at: version.at,
      keys: Object.fromEntries(
        [...keys].filter(([target]) => pictures.has(target)),
      ),
    });
    if (!read.success) {
      throw new Error(`the viewer made no view: ${read.error.message}`);
    }
    await store.writeView(name, read.data);
  } catch (error) {
    if (
      signal.reason === WRITTEN ||
      !(await isUnchanged(store.mockupsDir, name, entry).catch(() => false))
    ) {
      store.forget(name, drawnKeys);
    }
    throw error;
  }
}

/** The pages and states of `version` the customer file draws, with the input key each has now, as the export keys them; throws when the export would refuse the version. */
async function planVersion(
  { store, name, origin }: Pick<VersionDraw, "store" | "name" | "origin">,
  version: IdentifiedVersion["version"],
): Promise<{
  capture: CaptureRequest;
  screens: string[];
  keys: Map<string, PictureDigest>;
  served: ServedProject;
}> {
  const planned = await planCapture(
    { name, mockupsDir: store.mockupsDir, origin },
    JSON.stringify(version.spec),
  );
  if (!planned.ok) throw new Error(planned.message);
  const { capture, screens } = planned;
  const drawing = await drawnWith(planned);
  return {
    capture,
    screens,
    keys: pageKeys(version, capture.pages, drawing),
    served: drawing.served,
  };
}

/** Whether a page or state of `entry`, whose `view` was drawn of its content, has another input key now than the one it was drawn under, as a page the project serves it changed; false when it cannot be planned, as no draw of it would run. */
async function isStale(
  context: Pick<VersionDraw, "store" | "name" | "origin">,
  { version }: IdentifiedVersion,
  view: MockupView,
): Promise<boolean> {
  const planned = await planVersion(context, version).catch(() => undefined);
  if (!planned) return false;
  const drawn = Object.entries(view.keys);
  return (
    drawn.length !== planned.keys.size ||
    drawn.some(([target, key]) => planned.keys.get(target) !== key)
  );
}

/** The mockups of `mockupsDir`, by their folder. */
async function mockupsIn(mockupsDir: string): Promise<MockupName[]> {
  const entries = await readdir(mockupsDir).catch(() => []);
  return entries.flatMap((entry) => parseMockupName(entry) ?? []);
}

/** The drawing of one mockup: its timer, the version it draws, what stops its pass and whether one runs, whether it is to run again, and whether its next pass checks the newest version's view against what the project serves now. */
interface MockupDrawer {
  timer?: NodeJS.Timeout;
  drawing?: number;
  pass?: AbortController;
  running?: Promise<void>;
  again: boolean;
  recheck: boolean;
}

/** The drawing ahead of a process's mockups, as {@link startVersionDrawing} runs it. */
export interface VersionDrawing {
  /** Stops each draw under way and starts none, until the function it answers is called: an export draws meanwhile. What the draws kept counts for the export. */
  giveWay: () => Promise<() => void>;
  /** Stops every draw, and waits for those under way. */
  stop: () => Promise<void>;
}

/** What a pass of the drawing ahead of one mockup works with: where the pictures go, the dashboard, and what stops it. */
interface PassContext {
  store: PictureStore;
  name: MockupName;
  drawer: MockupDrawer;
  origin: () => string;
  signal: AbortSignal;
}

/** The browser of one pass, closed once `signal` aborts; undefined on a machine with no browser. */
async function passBrowser(
  origin: string,
  signal: AbortSignal,
): Promise<CaptureBrowser | undefined> {
  try {
    const browser = await ownerBrowser(origin, { install: false });
    signal.addEventListener(
      "abort",
      () => {
        browser.close().catch(() => undefined);
      },
      { once: true },
    );
    return browser;
  } catch (error) {
    if (error instanceof NoBrowserError) return undefined;
    throw error;
  }
}

/** Where the drawing ahead of `name` stands, told to the History of a staging alone. */
function tell(
  { store, name }: Pick<PassContext, "store" | "name">,
  drawing: MockupDrawing,
): void {
  if (store.staging) setDrawing(name, drawing);
}

/** How a draw that failed is told: a warning for a staging, which shows the versions drawn; out of one, a line only a debug log shows, as the next export draws what is missing. */
function logOf(store: PictureStore): (...args: unknown[]) => void {
  return store.staging ? Logging.Warn : Logging.Debug;
}

/** Draws each version of `pending` in `browser`, newest first, stopping at the first that fails or once the pass stops, adding the input key of each of their pages to `needed`; whether each was drawn. */
async function drawEach(
  context: PassContext,
  pending: readonly IdentifiedVersion[],
  { browser, needed }: { browser: CaptureBrowser; needed: Set<PictureDigest> },
): Promise<boolean> {
  const { store, name, drawer, origin, signal } = context;
  const open = () =>
    Promise.resolve({ context: browser.context, close: async () => {} });
  for (const entry of pending) {
    if (signal.aborted) return false;
    drawer.drawing = entry.id;
    tell(context, { state: "drawing", version: entry.version.seq });
    try {
      await drawVersion(
        { store, name, origin: origin(), signal, open, needed },
        entry.id,
      );
    } catch (error) {
      if (signal.aborted) return false;
      tell(context, { state: "failed", version: entry.version.seq });
      logOf(store)(
        `[DMS] mockup "${name}": version ${entry.version.seq} could not be drawn ahead`,
        error,
      );
      return false;
    } finally {
      drawer.drawing = undefined;
    }
  }
  return true;
}

/** The versions `versions` lacks a view of, newest first, as {@link pendingVersions} or {@link newestPending} say, and the newest first of all when `recheck` is set and a page of its view has another input key now. */
async function pendingOf(
  context: PassContext,
  versions: readonly IdentifiedVersion[],
  recheck: boolean,
): Promise<IdentifiedVersion[]> {
  const { store, name, origin } = context;
  const views = await store.views(name);
  const pending = store.staging
    ? pendingVersions(versions, views)
    : newestPending(versions, views);
  const newest = versions.at(-1);
  const view = newest && views.get(newest.id);
  if (!recheck || !newest || !view || pending.includes(newest)) return pending;
  const stale = await isStale({ store, name, origin: origin() }, newest, view);
  return stale ? [newest, ...pending] : pending;
}

/** One pass of the drawing ahead of a mockup: the versions it lacks, drawn, then what no later drawing needs, deleted, but the pictures of the versions it drew when one failed. */
async function drawPending(context: PassContext): Promise<void> {
  const { store, name, drawer, origin, signal } = context;
  const recheck = drawer.recheck;
  drawer.recheck = false;
  const versions = await readIdentifiedVersions(store.mockupsDir, name);
  const pending = await pendingOf(context, versions, recheck);
  if (signal.aborted) {
    drawer.recheck ||= recheck;
    return;
  }
  const needed = new Set<PictureDigest>();
  let isDrawn = true;
  if (pending.length > 0) {
    const browser = await passBrowser(origin(), signal);
    if (!browser) {
      drawer.recheck ||= recheck;
      return;
    }
    try {
      isDrawn = await drawEach(context, pending, { browser, needed });
    } finally {
      await browser.close();
    }
  }
  if (signal.aborted) {
    drawer.recheck ||= recheck;
    return;
  }
  await store.clean(name, needed);
  if (isDrawn) tell(context, { state: "ready" });
}

/**
 * Draws the pages of the mockups of `store` ahead, in the background, so an
 * export finds their pictures ready: each version once its history settled
 * for {@link SETTLE_MS}, its pages and states in the dashboard at `origin`,
 * as the customer file draws them, a page whose input key was drawn before
 * reusing that picture, one mockup at a time and one page at a time. With a
 * staging it draws every version from the first one drawn
 * ({@link pendingVersions}) and tells where each mockup stands through
 * `setDrawing`; without one, only the newest version. A
 * write to the version drawn stops its draw, which starts again once the
 * history settles; with a staging, a version overtaken by a newer one is
 * still drawn. At its start and once what modules register changed, as when
 * the project's module reloads after its page was edited, it checks the
 * newest version of each mockup against what the project serves now, and
 * draws the pages whose input key moved; such a change also stops the pass
 * that runs, which starts again once modules settle. A change to frontend code alone
 * tells it nothing: the next export draws those pages. It downloads no
 * browser, and says nothing on a machine that has none. Once a pass ends, it
 * deletes what no later drawing needs.
 */
export function startVersionDrawing(
  store: PictureStore,
  origin: () => string,
): VersionDrawing {
  const drawers = new Map<MockupName, MockupDrawer>();
  let isStopped = false;
  let giving = 0;
  let isDrawing = false;
  const drawerOf = (name: MockupName) => {
    const drawer = drawers.get(name) ?? { again: false, recheck: false };
    drawers.set(name, drawer);
    return drawer;
  };
  const settling = () =>
    Promise.allSettled(
      [...drawers.values()].flatMap((drawer) => drawer.running ?? []),
    );

  function run(name: MockupName): void {
    const drawer = drawerOf(name);
    drawer.timer = undefined;
    if (isDrawing || giving > 0) {
      drawer.again = true;
      return;
    }
    isDrawing = true;
    const pass = new AbortController();
    drawer.pass = pass;
    const context = { store, name, drawer, origin, signal: pass.signal };
    drawer.running = drawPending(context)
      .catch((error: unknown) =>
        logOf(store)(
          `[DMS] mockup "${name}": its pages could not be drawn ahead`,
          error,
        ),
      )
      .finally(() => {
        isDrawing = false;
        drawer.running = undefined;
        drawer.pass = undefined;
        if (!isStopped && giving === 0) scheduleWaiting();
      });
  }

  function scheduleWaiting(): void {
    for (const [name, drawer] of drawers) {
      if (drawer.again) schedule(name);
      drawer.again = false;
    }
  }

  function schedule(name: MockupName): void {
    if (isStopped) return;
    const drawer = drawerOf(name);
    clearTimeout(drawer.timer);
    drawer.timer = setTimeout(() => run(name), SETTLE_MS);
  }

  const stopListening = onVersionWritten((dir, name, id) => {
    if (dir !== store.mockupsDir) return;
    const drawer = drawerOf(name);
    if (
      drawer.drawing !== undefined &&
      (!store.staging || drawer.drawing === id)
    ) {
      drawer.again = true;
      drawer.pass?.abort(drawer.drawing === id ? WRITTEN : undefined);
    }
    schedule(name);
  });
  const recheck = (name: MockupName) => {
    drawerOf(name).recheck = true;
    schedule(name);
  };
  const stopModules = onModulesChanged(() => {
    for (const [name, drawer] of drawers) {
      drawer.pass?.abort();
      recheck(name);
    }
  });
  mockupsIn(store.mockupsDir)
    .then(async (names) => {
      await store.forgetGone(names);
      for (const name of names) recheck(name);
    })
    .catch(() => undefined);

  return {
    async giveWay() {
      giving += 1;
      for (const drawer of drawers.values()) {
        drawer.again ||=
          drawer.timer !== undefined || drawer.running !== undefined;
        clearTimeout(drawer.timer);
        drawer.timer = undefined;
        drawer.pass?.abort();
      }
      await settling();
      let isBack = false;
      return () => {
        if (isBack) return;
        isBack = true;
        giving -= 1;
        if (giving === 0 && !isStopped) scheduleWaiting();
      };
    },
    async stop() {
      isStopped = true;
      stopListening();
      stopModules();
      for (const drawer of drawers.values()) {
        clearTimeout(drawer.timer);
        drawer.pass?.abort();
      }
      await settling();
      clearDrawings();
    },
  };
}
