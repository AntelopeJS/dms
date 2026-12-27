import { shallowRef, type Ref, type ShallowRef } from "vue";
import type { JsonValue } from "../../../../dms-core/app/types/json";
import { textDigest } from "../../../../dms-core/app/utils/textDigest";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import type {
  PreviewBlockRect,
  PreviewNavigation,
  PreviewRect,
  PreviewVariables,
} from "./blockPreviewMessages";
import { parseBlockRects, parseRect } from "./blockPreviewRects";
import { isObjectValue } from "./json";
import type { MockupPageState } from "./mockup";
import {
  mockupPageRender,
  sidebarExtras,
  type MockupSidebarExtras,
} from "./mockupFrame";
import type { SketchScheme } from "./sketch";

/** The image of a page of a mockup in one color scheme of the dashboard, drawn once by the page's live preview. */
export interface PageCapture {
  /** The page the image shows. */
  page: string;
  /** The dashboard's color scheme the page was drawn in. */
  scheme: SketchScheme;
  /** What drew the page, as {@link captureKey} names it: a page whose key is another is out of date. */
  key: string;
  /** An object URL of the image, WebP where the browser encodes it. */
  url: string;
  /** The height of the page the image shows, as its preview reported it. */
  height?: number;
  /** Where each block of the page sat in the image, for the pins of a frame no live preview reported. */
  blocks?: PreviewBlockRect[];
  /** The box of the page's own content in the image: its header and blocks, without the dashboard drawn around them. */
  content?: PreviewRect;
}

/** What the live preview of a page reported of the drawing it was captured from. */
export interface CapturedLayout {
  height?: number;
  blocks?: PreviewBlockRect[];
  content?: PreviewRect;
}

/** The captures of a mockup: one per page and scheme, which {@link captureOf}, {@link findCapture} and {@link shownCapture} read. */
export type PageCaptures = ReadonlyMap<string, PageCapture>;

/** The scheme the dashboard is not in. */
export function otherScheme(scheme: SketchScheme): SketchScheme {
  return scheme === "light" ? "dark" : "light";
}

function slotOf(page: string, scheme: SketchScheme): string {
  return `${scheme}:${page}`;
}

/** The capture of `page` taken in `scheme`, stale or not; undefined while it has none. */
export function captureOf(
  captures: PageCaptures,
  page: string,
  scheme: SketchScheme,
): PageCapture | undefined {
  return captures.get(slotOf(page, scheme));
}

/**
 * The capture of `page` drawn from `key`, in either scheme: a page that
 * names its own theme draws the same in both, so one capture serves both.
 */
export function findCapture(
  captures: PageCaptures,
  page: string,
  key: string,
): PageCapture | undefined {
  return (["light", "dark"] as const)
    .map((scheme) => captureOf(captures, page, scheme))
    .find((capture) => capture?.key === key);
}

/**
 * The image a frame shows for `page` while the dashboard is in `scheme`: the
 * capture drawn from `key` when there is one, else the one taken in `scheme`,
 * else the other scheme's, out of date but better than a blank frame.
 */
export function shownCapture(
  captures: PageCaptures,
  page: string,
  scheme: SketchScheme,
  key?: string,
): PageCapture | undefined {
  return (
    (key === undefined ? undefined : findCapture(captures, page, key)) ??
    captureOf(captures, page, scheme) ??
    captureOf(captures, page, otherScheme(scheme))
  );
}

/**
 * What a page is drawn with of the design system: the fingerprint of the
 * design the dashboard's stylesheet holds, and the CSS variables a frame
 * draws over it, which a design not written yet, or a system other than the ★, changes.
 */
export interface DrawnDesign {
  fingerprint: string;
  variables: PreviewVariables;
  /** The only color mode the design system supports, which every page is drawn in; none when it supports both. */
  fixedScheme?: SketchScheme;
}

/** The sidebar's menu, left out of a page's key: it lists every page, so one page changing would recapture them all. */
const NO_MENU: PreviewNavigation = { sections: [] };

/** Changes with how a preview draws a capture, or with what the server keeps of one, so that every image taken before it is out of date. */
const CAPTURE_VERSION = 8;

/**
 * What draws `page` alone: a digest of its own state as the preview is sent
 * it, of the sidebar's sketches and workspace switcher, from `sidebar`, of the
 * route of its fixture batch, which holds the digest of the rows it draws, of
 * the language it is drawn in: its own, else `locale`, the viewer's, which the
 * frame follows when the page names none, and of the design it is drawn with,
 * `design`. `scheme` is the canvas's, which a page that names no theme is
 * drawn in.
 *
 * The sidebar's menu is left out, so a change to another page, or to the
 * pages' order or titles, keeps this page's key. A change to the page, its
 * theme or locale, its fixtures, the sketches, the tenant, the design, written
 * or not, or the scheme gives a new key; so does the viewer's language for a
 * page that names none. The key is short, and made of letters, digits and dashes, so the
 * server keeps it as the name of what its image was drawn from.
 */
export function captureKey(
  page: MockupPageState,
  locale: string,
  design: DrawnDesign,
  scheme: SketchScheme,
  sidebar: MockupSidebarExtras = {},
): string {
  return designedCaptureKey(
    pageDrawingDigest(page, locale, scheme, sidebar, design.fixedScheme),
    design,
  );
}

/** The part of {@link captureKey} that `page` makes alone, whatever the design: a design being tried keeps it. */
export function pageDrawingDigest(
  page: MockupPageState,
  locale: string,
  scheme: SketchScheme,
  sidebar: MockupSidebarExtras = {},
  fixed?: SketchScheme,
): string {
  return textDigest(
    JSON.stringify([
      page.fixtures ?? null,
      page.options.locale ?? locale,
      mockupPageRender(
        page,
        page.tree,
        { ...NO_MENU, ...sidebarExtras(sidebar) },
        scheme,
        { fixed },
      ),
    ]),
  );
}

/** The {@link captureKey} of the page whose {@link pageDrawingDigest} is `digest`, drawn with `design`. */
export function designedCaptureKey(
  digest: string,
  design: DrawnDesign,
): string {
  return `c${CAPTURE_VERSION}-${textDigest(
    JSON.stringify([digest, design.fingerprint, design.variables]),
  )}`;
}

/**
 * The captures of each mockup, kept outside the viewer, which the dashboard
 * builds again on a step of the browser's history, so a viewer built again,
 * or another view of the mockup, can show a page the Overview drew.
 */
const stores = new Map<string, ShallowRef<PageCaptures>>();

function storeOf(name: string): ShallowRef<PageCaptures> {
  const known = stores.get(name);
  if (known) return known;
  const made = shallowRef<PageCaptures>(new Map());
  stores.set(name, made);
  return made;
}

/** The captures of the mockup `name`, replaced as a whole on each change: read them reactively. */
export function mockupCaptures(name: string): Readonly<Ref<PageCaptures>> {
  return storeOf(name);
}

/** The capture of `page` of the mockup `name` taken in `scheme`, stale or not; undefined while it has none. */
export function pageCapture(
  name: string,
  page: string,
  scheme: SketchScheme,
): PageCapture | undefined {
  return captureOf(storeOf(name).value, page, scheme);
}

/** What {@link storePageCapture} keeps: `image` as the capture of `page` in `scheme`, drawn from `key` at the height and with the blocks it carries. */
export interface TakenCapture extends CapturedLayout {
  page: string;
  scheme: SketchScheme;
  key: string;
  image: Blob;
}

/** Keeps `taken` as the capture of its page of the mockup `name` in its scheme, and releases the image it replaces. */
export function storePageCapture(
  name: string,
  { page, scheme, key, image, ...drawn }: TakenCapture,
): void {
  const store = storeOf(name);
  const slot = slotOf(page, scheme);
  const replaced = store.value.get(slot);
  store.value = new Map(store.value).set(slot, {
    page,
    scheme,
    key,
    url: URL.createObjectURL(image),
    ...drawn,
  });
  if (replaced) URL.revokeObjectURL(replaced.url);
}

/** Releases the captures of the mockup `name` whose page is not in `pages`, and keeps the others. */
export function keepPageCaptures(name: string, pages: Iterable<string>): void {
  const store = stores.get(name);
  if (!store) return;
  const kept = new Set(pages);
  const gone = [...store.value].filter(([, { page }]) => !kept.has(page));
  if (!gone.length) return;
  for (const [, { url }] of gone) URL.revokeObjectURL(url);
  store.value = new Map(
    [...store.value].filter(([, { page }]) => kept.has(page)),
  );
}

/** Whether this tab holds the capture of a page of any mockup. */
export function holdsMockupCaptures(): boolean {
  return [...stores.values()].some((store) => store.value.size > 0);
}

/**
 * What the server holds of each mockup's first page as far as this browser
 * session knows, as the page and the capture key it was sent from.
 */
const sent = new Map<string, string>();

/**
 * Takes the right to send the capture of `page`, drawn from `key`, as the
 * image of the mockup `name`. False when it was sent already, or is being
 * sent, so each drawing of a first page is sent once per session.
 */
export function claimCaptureUpload(
  name: string,
  page: string,
  key: string,
): boolean {
  const claim = JSON.stringify([page, key]);
  if (sent.get(name) === claim) return false;
  sent.set(name, claim);
  return true;
}

/** Gives back a claim whose upload failed, so the same capture is sent again the next time it is current. */
export function releaseCaptureUpload(
  name: string,
  page: string,
  key: string,
): void {
  if (sent.get(name) === JSON.stringify([page, key])) sent.delete(name);
}

/** The images a data URL of an image holds, which is how the server sends one. */
const IMAGE_DATA_URL = /^data:image\/(?:webp|png);base64,/;

/**
 * One capture as `GET /captures` answers it, for `page` in `scheme`; undefined
 * when its key or image is not a string, its image is not a WebP or PNG data
 * URL, or its blocks are not all a path and a box.
 */
function parseSeededCapture(
  page: string,
  scheme: SketchScheme,
  entry: JsonValue | undefined,
): PageCapture | undefined {
  if (!isObjectValue(entry)) return undefined;
  const { key, src, height, blocks } = entry;
  const content = parseRect(entry.content);
  if (!isString(key) || !isString(src) || !IMAGE_DATA_URL.test(src)) {
    return undefined;
  }
  const drawn = blocks === undefined ? undefined : parseBlockRects(blocks);
  if (blocks !== undefined && drawn === undefined) return undefined;
  return {
    page,
    scheme,
    key,
    url: src,
    ...(isNumber(height) &&
      Number.isFinite(height) &&
      height >= 0 && { height }),
    ...(drawn && { blocks: drawn }),
    ...(content && { content }),
  };
}

/**
 * The captures `GET /captures` answered, by page id and scheme. An entry that
 * {@link parseSeededCapture} refuses is left out, so a page nothing sound is
 * known of is drawn live as if it had no capture.
 */
export function parseSeededCaptures(
  value: JsonValue | undefined,
): PageCaptures {
  const captures = new Map<string, PageCapture>();
  if (!isObjectValue(value)) return captures;
  for (const [page, schemes] of Object.entries(value)) {
    if (!isObjectValue(schemes)) continue;
    for (const scheme of ["light", "dark"] as const) {
      const capture = parseSeededCapture(page, scheme, schemes[scheme]);
      if (capture) captures.set(slotOf(page, scheme), capture);
    }
  }
  return captures;
}

/**
 * What the server holds of each mockup's pages as far as this browser session
 * knows, by mockup: the key of the one capture it keeps of each page and
 * scheme.
 */
const persisted = new Map<string, Map<string, string>>();

/** Whether the server holds the capture of `page` of the mockup `name` for `key`, in either scheme. */
export function isCapturePersisted(
  name: string,
  page: string,
  key: string,
): boolean {
  const held = persisted.get(name);
  return (["light", "dark"] as const).some(
    (scheme) => held?.get(slotOf(page, scheme)) === key,
  );
}

/** Records that the server holds the capture of `page` of the mockup `name` in `scheme` for `key`, in place of the one it held. */
export function markCapturePersisted(
  name: string,
  page: string,
  scheme: SketchScheme,
  key: string,
): void {
  const held = persisted.get(name) ?? new Map<string, string>();
  held.set(slotOf(page, scheme), key);
  persisted.set(name, held);
}

/** The mockups whose captures were read from the server in this session. */
const seeded = new Set<string>();

/** Whether the captures of the mockup `name` were read from the server in this session. */
export function hasSeededCaptures(name: string): boolean {
  return seeded.has(name);
}

/**
 * Keeps the captures the server held for the mockup `name`, but for a page
 * and scheme this browser captured since it asked: a capture taken here is
 * never replaced by one read later. What is kept is what the server holds.
 */
export function seedPageCaptures(name: string, captures: PageCaptures): void {
  const store = storeOf(name);
  const next = new Map(store.value);
  for (const [slot, capture] of captures) {
    if (!persisted.get(name)?.has(slot)) {
      markCapturePersisted(name, capture.page, capture.scheme, capture.key);
    }
    if (!next.has(slot)) next.set(slot, capture);
  }
  store.value = next;
  seeded.add(name);
}

/** Forgets every capture of the mockup `name`, and releases its images. */
export function clearMockupCaptures(name: string): void {
  sent.delete(name);
  persisted.delete(name);
  seeded.delete(name);
  const store = storeOf(name);
  for (const { url } of store.value.values()) URL.revokeObjectURL(url);
  store.value = new Map();
}

/** Releases the captures and the upload claim of every mockup not in `names`, and keeps the others. */
export function keepMockupCaptures(names: Iterable<string>): void {
  const kept = new Set(names);
  for (const name of new Set([...stores.keys(), ...sent.keys()])) {
    if (!kept.has(name)) clearMockupCaptures(name);
  }
}
