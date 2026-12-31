import { type MockupPageState, readQueryValue } from "./mockup";
import { STUDIO_PATH } from "./studioPath";

export { isStudioPath, STUDIO_PATH } from "./studioPath";

/** The Studio's page that creates a mockup, which is why no mockup is named `new`. */
export const STUDIO_NEW_PATH = `${STUDIO_PATH}/new`;

/** The viewer of the mockup `name`, in the Studio. */
export function mockupViewerPath(name: string): string {
  return `${STUDIO_PATH}/${encodeURIComponent(name)}`;
}

/** The mockup whose viewer `path` is, a trailing slash or not, or undefined for any other path, the New mockup page included. */
export function mockupNameOfPath(path: string): string | undefined {
  const trimmed = path.replace(/\/+$/, "");
  if (!trimmed.startsWith(`${STUDIO_PATH}/`) || trimmed === STUDIO_NEW_PATH) {
    return undefined;
  }
  const segment = trimmed.slice(STUDIO_PATH.length + 1);
  if (segment === "" || segment.includes("/")) return undefined;
  try {
    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

const PAGE_QUERY = "page";

/** The link to the page `id` of the mockup the viewer shows: what a click in the preview follows to open it. */
export function mockupPageHref(id: string): string {
  return `${STUDIO_PATH}?${PAGE_QUERY}=${encodeURIComponent(id)}`;
}

/** The viewer's query naming the row a page with a route shows. */
export const RECORD_QUERY = "record";

/** The viewer's query naming the state the page on screen is drawn in. */
export const STATE_QUERY = "state";

/** The viewer's query that opens the module store in place of a page. */
export const STORE_QUERY = "store";

/** The viewer's query naming the editor's mode. */
export const MODE_QUERY = "mode";

/** The viewer's query naming what the Design system tab has selected. */
export const COMPONENT_QUERY = "component";

/** The viewer's query naming the node the Design system tab's Focus is on. */
export const FOCUS_QUERY = "focus";

/** The viewer's query naming the space the diagram and the search show. */
export const SPACE_QUERY = "space";

/** The viewer's query naming the flow the Flows tab shows. */
export const FLOW_QUERY = "flow";

/**
 * The query parameters the viewer and its preview read themselves: the
 * page, the open module store, the canvas width, the data shown,
 * the preview's state, its fixtures-only switch, the editor's mode and
 * Components selection, the space shown and the flow shown.
 */
const VIEWER_QUERY_KEYS: ReadonlySet<string> = new Set([
  PAGE_QUERY,
  STORE_QUERY,
  "width",
  "data",
  STATE_QUERY,
  "fixtures",
  MODE_QUERY,
  COMPONENT_QUERY,
  FOCUS_QUERY,
  SPACE_QUERY,
  FLOW_QUERY,
]);

/**
 * The query of the page the viewer shows, which its tables'
 * `queryParamFilters` and its `{{query.X}}` tokens read: the viewer's URL
 * query, `?record=` included, without the parameters the viewer reads
 * itself. None when nothing is left.
 */
export function mockupPageQuery(
  query: Readonly<
    Record<string, string | null | readonly (string | null)[] | undefined>
  >,
): Record<string, string> | undefined {
  const entries = Object.entries(query).flatMap(([key, value]) => {
    const read = readQueryValue(value);
    return VIEWER_QUERY_KEYS.has(key) || read === undefined
      ? []
      : [[key, read] as const];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** A page of the mockup a link opens, and the row it shows there. */
export interface MockupLink {
  page: string;
  record?: string;
  /** The state of the page the link draws it in. */
  state?: string;
}

/**
 * The mockup page `href` links to, read against `base`, or undefined for a
 * link anywhere else: another site, another page of the dashboard, or a
 * Studio URL naming no page. A compiled spec's links point at a mockup's
 * viewer, and {@link mockupPageHref}'s at the Studio itself, which opens the
 * mockup on screen.
 */
export function mockupLinkOf(
  href: string,
  base: string,
): MockupLink | undefined {
  if (!URL.canParse(href, base)) return undefined;
  const url = new URL(href, base);
  if (url.origin !== new URL(base).origin) return undefined;
  if (
    url.pathname !== STUDIO_PATH &&
    mockupNameOfPath(url.pathname) === undefined
  ) {
    return undefined;
  }
  const page = url.searchParams.get(PAGE_QUERY);
  if (!page) return undefined;
  const record = url.searchParams.get(RECORD_QUERY);
  const state = url.searchParams.get(STATE_QUERY);
  return {
    page,
    ...(record && { record }),
    ...(state && { state }),
  };
}

/**
 * The row a page opens on when a link of the page on screen names none: the
 * row on screen, when the link goes to a sub-page of it that takes a row, as
 * a detail page's link to its own edit page does. Else none, and the page
 * shows its sample row.
 */
export function followedRecord(
  target: Pick<MockupPageState, "parent" | "route"> | undefined,
  current: Pick<MockupPageState, "id" | "route"> | undefined,
  record: string | undefined,
): string | undefined {
  if (!target?.route || !current?.route || target.parent !== current.id) {
    return undefined;
  }
  return record ?? current.route.sample;
}

/**
 * The route parameters the blocks of `page` fill their `{{params.X}}` tokens
 * with: its route's, set to the row a link named, else to its sample row.
 * None for a page without a route, or with no row to show.
 */
export function mockupPageParams(
  page: Pick<MockupPageState, "route">,
  record: string | undefined,
): Record<string, string> | undefined {
  const value = record ?? page.route?.sample;
  return page.route && value !== undefined
    ? { [page.route.param]: value }
    : undefined;
}
