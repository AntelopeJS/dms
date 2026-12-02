import { shallowRef, type Ref, type ShallowRef } from "vue";
import type {
  PreviewBlockRect,
  PreviewNavigation,
  PreviewVariables,
} from "./blockPreviewMessages";
import type { PreviewTheme } from "./blockPreview";
import type { MockupPageState } from "./mockup";
import { mockupPageRender } from "./mockupFrame";
import { mockupDataTree } from "./mockupRealData";

/** The image of a page of a mockup, drawn once by the page's live preview. */
export interface PageCapture {
  /** What drew the page, as {@link captureKey} names it: a page whose key is another is out of date. */
  key: string;
  /** An object URL of the image, WebP where the browser encodes it. */
  url: string;
  /** The height of the page the image shows, as its preview reported it. */
  height?: number;
  /** Where each block of the page sat in the image, for the pins of a frame no live preview reported. */
  blocks?: PreviewBlockRect[];
}

/** What the live preview of a page reported of the drawing it was captured from. */
export interface CapturedLayout {
  height?: number;
  blocks?: PreviewBlockRect[];
}

/** The captures of a mockup by page id. */
export type PageCaptures = ReadonlyMap<string, PageCapture>;

/** The sidebar every page is drawn in, which is the same for all of them and so says nothing of one. */
const NO_NAVIGATION: PreviewNavigation = { sections: [] };

/**
 * What draws `page` alone: its own state as the preview is sent it, minus
 * the sidebar, whether it reads real data, and the CSS variables it is drawn
 * with, in the canvas's `scheme`. Another page changing, or the pages' order
 * or titles, leaves the key as it was; changing the page itself, its theme or
 * locale, the scheme, Real data or the variables does not.
 */
export function captureKey(
  page: MockupPageState,
  realData: boolean,
  variables: PreviewVariables,
  scheme: PreviewTheme,
): string {
  return JSON.stringify([
    realData,
    mockupPageRender(
      page,
      mockupDataTree(page, realData),
      NO_NAVIGATION,
      scheme,
    ),
    variables,
  ]);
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

/** The capture of `page` of the mockup `name`, stale or not; undefined while it has none. */
export function pageCapture(
  name: string,
  page: string,
): PageCapture | undefined {
  return storeOf(name).value.get(page);
}

/** Keeps `image` as the capture of `page` of the mockup `name`, drawn from `key` at the height and with the blocks of `drawn`, and releases the image it replaces. */
export function storePageCapture(
  name: string,
  page: string,
  key: string,
  image: Blob,
  drawn: CapturedLayout = {},
): void {
  const store = storeOf(name);
  const replaced = store.value.get(page);
  store.value = new Map(store.value).set(page, {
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
  const gone = [...store.value].filter(([page]) => !kept.has(page));
  if (!gone.length) return;
  for (const [, { url }] of gone) URL.revokeObjectURL(url);
  store.value = new Map([...store.value].filter(([page]) => kept.has(page)));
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

/** Forgets every capture of the mockup `name`, and releases its images. */
export function clearMockupCaptures(name: string): void {
  sent.delete(name);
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
