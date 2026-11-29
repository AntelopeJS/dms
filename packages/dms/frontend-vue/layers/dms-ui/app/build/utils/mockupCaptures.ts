import { shallowRef, type Ref, type ShallowRef } from "vue";
import type { PreviewNavigation } from "./blockPreviewMessages";
import type { MockupPageState } from "./mockup";
import { mockupPageRender } from "./mockupFrame";
import { mockupDataTree } from "./mockupRealData";

/** The image of a page of a mockup, drawn once by the page's live preview. */
export interface PageCapture {
  /** What drew the page, as {@link captureKey} names it: a page whose key is another is out of date. */
  key: string;
  /** An object URL of the image, WebP where the browser encodes it. */
  url: string;
}

/** The captures of a mockup by page id. */
export type PageCaptures = ReadonlyMap<string, PageCapture>;

/** The sidebar every page is drawn in, which is the same for all of them and so says nothing of one. */
const NO_NAVIGATION: PreviewNavigation = { sections: [] };

/**
 * What draws `page` alone: its own state as the preview is sent it, minus
 * the sidebar, and whether it reads real data. Another page changing, or
 * the pages' order or titles, leaves the key as it was; changing the page
 * itself, its theme or locale, or Real data does not.
 */
export function captureKey(page: MockupPageState, realData: boolean): string {
  return JSON.stringify([
    realData,
    mockupPageRender(page, mockupDataTree(page, realData), NO_NAVIGATION),
  ]);
}

/**
 * The captures of each mockup, kept outside the viewer, which the dashboard
 * builds again on a step of the browser's history, so the list of mockups
 * can show a page the Overview drew.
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

/** Keeps `image` as the capture of `page` of the mockup `name`, drawn from `key`, and releases the image it replaces. */
export function storePageCapture(
  name: string,
  page: string,
  key: string,
  image: Blob,
): void {
  const store = storeOf(name);
  const replaced = store.value.get(page);
  store.value = new Map(store.value).set(page, {
    key,
    url: URL.createObjectURL(image),
  });
  if (replaced) URL.revokeObjectURL(replaced.url);
}

/** Forgets every capture of the mockup `name`, and releases its images. */
export function clearMockupCaptures(name: string): void {
  const store = storeOf(name);
  for (const { url } of store.value.values()) URL.revokeObjectURL(url);
  store.value = new Map();
}
