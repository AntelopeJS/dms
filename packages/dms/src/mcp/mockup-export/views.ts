import { readdir } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  clearDrawings,
  DMS_VERSION,
  digestOfJson,
  historyDirectory,
  type IdentifiedVersion,
  isJsonObject,
  type JsonObject,
  keepPicture,
  type MockupName,
  type MockupVersion,
  type MockupView,
  onVersionWritten,
  parseMockupName,
  type PictureDigest,
  readIdentifiedVersions,
  readViews,
  removeUnusedPictures,
  setDrawing,
  toJsonObject,
  versionDigest,
  type ViewPicture,
  viewSchema,
  writeView,
} from "../../mockup";
import type { Page } from "../page-verify/playwright";
import { studioUrl } from "../page-verify/studio-frame";
import { type CaptureRequest, captureScreens } from "./capture";
import { planCapture } from "./index";

/** How long a mockup's history stays unwritten before its versions are drawn: an AI run writes in bursts, and each write may still change the newest version. */
const SETTLE_MS = 15_000;
/** How long the viewer may take to load the version it is asked to draw, with its design. */
const VERSION_TIMEOUT_MS = 60_000;

/** The fields of a spec page that draw the page alone; the others place it in the menu every page shows, and its fixtures feed its sub-pages and the pages naming the same entity. */
const OWN_FIELDS = new Set([
  "custom",
  "html",
  "css",
  "height",
  "states",
  "tree",
]);

/** The two images of a page's picture as the viewer encodes them, each a data URL, and the height the diagram draws it at. */
interface EncodedPicture {
  thumbnail: string;
  full: string;
  height: number;
}

/** What the viewer at `?version=` offers the drawing, once that version and its design are in place (`useVersionDrawing`). */
interface ViewerDrawing {
  version: number;
  picture: (png: string) => Promise<EncodedPicture>;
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
 * The versions of `versions` to draw, newest first: each from the first one
 * a view was drawn of, or the newest when none was, whose view is missing or
 * was drawn from another content. An older version was made before the
 * Studio drew versions, and keeps no picture.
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

/**
 * The input key of each page and state `targets` draws of `version`: what
 * its picture is drawn from, the page itself, and what every page shows,
 * its menu, the rest of the spec but the flows, the compositions and the
 * design version it used, and the version of the DMS. A later version whose
 * page has the same key shows the same picture.
 */
export function pageKeys(
  version: Pick<MockupVersion, "spec" | "uses" | "design">,
  targets: CaptureRequest["pages"],
  tenant: string | undefined,
): Map<string, PictureDigest> {
  const { pages, flows: _flows, $schema: _schema, ...rest } = version.spec;
  const specPages = Array.isArray(pages) ? pages.filter(isJsonObject) : [];
  const menu = specPages.map((page) =>
    Object.fromEntries(
      Object.entries(page).filter(([key]) => !OWN_FIELDS.has(key)),
    ),
  );
  const shared = digestOfJson({
    spec: rest,
    menu,
    drawn: toJsonObject({ uses: version.uses, design: version.design }),
    dms: DMS_VERSION,
    tenant: tenant ?? null,
  });
  const byId = new Map(specPages.map((page) => [page.id, page]));
  return new Map(
    targets.map((target) => [
      target.id,
      digestOfJson({
        shared,
        page: byId.get(target.state?.page ?? target.id) ?? null,
        state: target.state?.name ?? null,
      }),
    ]),
  );
}

/** The picture each input key shows in one of `views`. */
function picturesByKey(
  views: Iterable<MockupView>,
): Map<PictureDigest, ViewPicture> {
  const byKey = new Map<PictureDigest, ViewPicture>();
  for (const view of views) {
    const keys = new Map(Object.entries(view.keys));
    for (const page of view.pages) {
      for (const drawn of [page, ...(page.states ?? [])]) {
        const key = keys.get(drawn.id);
        if (key && drawn.picture) byKey.set(key, drawn.picture);
      }
    }
  }
  return byKey;
}

/** The bytes of the data URL `url`. */
function bytesOf(url: string): Buffer {
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** The viewer of `page` once it shows `version` with its design, drawing nothing before. */
async function viewerAt(page: Page, version: number): Promise<void> {
  await page.waitForFunction(
    (asked) => window.dmsVersionDrawing?.version === asked,
    version,
    { timeout: VERSION_TIMEOUT_MS },
  );
}

/** What a draw of one version needs: the mockup, where mockups live, the dashboard, and what stops it. */
interface VersionDraw {
  name: MockupName;
  mockupsDir: string;
  origin: string;
  signal: AbortSignal;
}

/**
 * Draws `entry` in the viewer as it was, at `?version=`: each of its pages
 * and states whose input key no view of `views` showed yet, as the customer
 * file draws them, then the view the customer file's own code makes of them
 * in that viewer. Keeps its pictures first, then its view, whole, so a
 * commit made meanwhile holds no half view. Rejects once `signal` aborts,
 * when a page or state has no picture, or when the version shows another
 * number or content by the end, as a merge of another branch's history
 * can make it: no view is kept then.
 */
async function drawVersion(
  { name, mockupsDir, origin, signal }: VersionDraw,
  { id, version }: IdentifiedVersion,
  views: ReadonlyMap<number, MockupView>,
): Promise<MockupView> {
  const folder = historyDirectory(mockupsDir, name);
  const options = { annotations: false, includeSchema: false };
  const planned = await planCapture(
    { name, mockupsDir, origin, options },
    JSON.stringify(version.spec),
    "customer-file",
  );
  if (!planned.ok) throw new Error(planned.message);
  const { capture, screens } = planned;
  const keys = pageKeys(version, capture.pages, capture.saasTenant);
  const known = picturesByKey(views.values());
  const pictures = new Map<string, ViewPicture>();
  for (const [target, key] of keys) {
    const picture = known.get(key);
    if (picture) pictures.set(target, picture);
  }
  const request: CaptureRequest = {
    ...capture,
    version: version.seq,
    pages: capture.pages.filter((target) => !pictures.has(target.id)),
  };
  const control = { onDrawn: () => undefined, signal };
  const data = await captureScreens(
    request,
    control,
    async (shots, context) => {
      const page = await context.newPage();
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
      for (const [target, png] of shots) {
        signal.throwIfAborted();
        const encoded = await page.evaluate(async (base64) => {
          const drawing = window.dmsVersionDrawing;
          if (!drawing) throw new Error("the viewer left the version");
          return drawing.picture(base64);
        }, png.toString("base64"));
        const thumbnail = await keepPicture(folder, bytesOf(encoded.thumbnail));
        const full = await keepPicture(folder, bytesOf(encoded.full));
        if (thumbnail && full) {
          pictures.set(target, { thumbnail, full, height: encoded.height });
        }
      }
      return page.evaluate(
        async (input) => {
          const drawing = window.dmsVersionDrawing;
          if (!drawing) throw new Error("the viewer left the version");
          return drawing.view(input);
        },
        { drawn: screens, pictures: Object.fromEntries(pictures) },
      );
    },
  );
  signal.throwIfAborted();
  const undrawn = capture.pages.filter((target) => !pictures.has(target.id));
  if (undrawn.length > 0) {
    throw new Error(
      `${undrawn.map((target) => target.id).join(", ")} not drawn`,
    );
  }
  const now = (await readIdentifiedVersions(mockupsDir, name)).find(
    (entry) => entry.id === id,
  );
  if (
    now?.version.seq !== version.seq ||
    versionDigest(now.version) !== versionDigest(version)
  ) {
    throw new Error(
      "the version changed its number or content as it was drawn",
    );
  }
  const read = viewSchema.safeParse({
    ...data,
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
  await writeView(folder, read.data);
  return read.data;
}

/** The mockups of `mockupsDir`, by their folder. */
async function mockupsIn(mockupsDir: string): Promise<MockupName[]> {
  const entries = await readdir(mockupsDir).catch(() => []);
  return entries.flatMap((entry) => parseMockupName(entry) ?? []);
}

/** The drawing of one mockup: its timer, the version it draws and what stops it, whether a pass runs, and whether a write came during it. */
interface MockupDrawer {
  timer?: NodeJS.Timeout;
  drawing?: { id: number; abort: AbortController };
  running?: Promise<void>;
  again: boolean;
}

/**
 * Draws each version of every mockup of `mockupsDir` for the staging, in
 * the background, once its history settled for {@link SETTLE_MS}: its pages
 * and states in the dashboard at `origin`, as the customer file draws them,
 * kept with its view in the mockup's `history/` ({@link pendingVersions}
 * says which). A write that changes the version drawn stops its draw, which
 * starts again once the history settles; a version overtaken by a newer one
 * is still drawn. Tells where each mockup's drawing stands through
 * `setDrawing`. Answers what stops it, which waits for the draws under way.
 */
export function startVersionDrawing(
  mockupsDir: string,
  origin: () => string,
): () => Promise<void> {
  const drawers = new Map<MockupName, MockupDrawer>();
  let isStopped = false;
  const drawerOf = (name: MockupName) => {
    const drawer = drawers.get(name) ?? { again: false };
    drawers.set(name, drawer);
    return drawer;
  };

  async function drawPending(name: MockupName, drawer: MockupDrawer) {
    const folder = historyDirectory(mockupsDir, name);
    const views = await readViews(folder);
    const pending = pendingVersions(
      await readIdentifiedVersions(mockupsDir, name),
      views,
    );
    for (const entry of pending) {
      if (isStopped) return;
      const abort = new AbortController();
      drawer.drawing = { id: entry.id, abort };
      setDrawing(name, { state: "drawing", version: entry.version.seq });
      try {
        const draw = {
          name,
          mockupsDir,
          origin: origin(),
          signal: abort.signal,
        };
        views.set(entry.id, await drawVersion(draw, entry, views));
      } catch (error) {
        if (abort.signal.aborted) return;
        setDrawing(name, { state: "failed", version: entry.version.seq });
        Logging.Warn(
          `[DMS] mockup "${name}": version ${entry.version.seq} could not be drawn for the staging`,
          error,
        );
        return;
      } finally {
        drawer.drawing = undefined;
      }
    }
    await removeUnusedPictures(folder);
    setDrawing(name, { state: "ready" });
  }

  function run(name: MockupName): void {
    const drawer = drawerOf(name);
    drawer.timer = undefined;
    if (drawer.running) {
      drawer.again = true;
      return;
    }
    drawer.running = drawPending(name, drawer)
      .catch((error: unknown) =>
        Logging.Warn(
          `[DMS] mockup "${name}": its versions could not be drawn for the staging`,
          error,
        ),
      )
      .finally(() => {
        drawer.running = undefined;
        if (drawer.again && !isStopped) {
          drawer.again = false;
          schedule(name);
        }
      });
  }

  function schedule(name: MockupName): void {
    if (isStopped) return;
    const drawer = drawerOf(name);
    clearTimeout(drawer.timer);
    drawer.timer = setTimeout(() => run(name), SETTLE_MS);
  }

  const stopListening = onVersionWritten((dir, name, id) => {
    if (dir !== mockupsDir) return;
    const drawer = drawerOf(name);
    if (drawer.drawing?.id === id) drawer.drawing.abort.abort();
    schedule(name);
  });
  mockupsIn(mockupsDir)
    .then((names) => {
      for (const name of names) schedule(name);
    })
    .catch(() => undefined);

  return async () => {
    isStopped = true;
    stopListening();
    for (const drawer of drawers.values()) {
      clearTimeout(drawer.timer);
      drawer.drawing?.abort.abort();
    }
    await Promise.allSettled(
      [...drawers.values()].flatMap((drawer) => drawer.running ?? []),
    );
    clearDrawings();
  };
}
