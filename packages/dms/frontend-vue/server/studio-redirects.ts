import type { DmsServerEvent } from "#dms/server";

const PERMANENT_REDIRECT = 308;
const NOT_FOUND = 404;
const NEW_FLAG = "new";
const NEW_FLAG_VALUE = "1";
/** The query keys the old `/mockups?new=1` link carried over to the New mockup page. */
const NEW_PREFILL_KEYS: ReadonlySet<string> = new Set(["title", "description"]);

/** The pairs of `search` as they were written, each with its decoded key. */
function queryPairs(search: string): { key: string; text: string }[] {
  return search
    .replace(/^\?/, "")
    .split("&")
    .filter((text) => text !== "")
    .map((text) => ({
      text,
      key: new URLSearchParams(text).keys().next().value ?? "",
    }));
}

function withQuery(path: string, pairs: readonly { text: string }[]): string {
  return pairs.length === 0
    ? path
    : `${path}?${pairs.map(({ text }) => text).join("&")}`;
}

/** The old list: `/mockups`, whose `?new=1` link opened the New mockup page. */
function oldList(url: URL): string {
  const pairs = queryPairs(url.search);
  if (url.searchParams.get(NEW_FLAG) !== NEW_FLAG_VALUE) {
    return withQuery("/studio", pairs);
  }
  return withQuery(
    "/studio/new",
    pairs.filter(({ key }) => NEW_PREFILL_KEYS.has(key)),
  );
}

/** The old viewer: `/mockup?name=x`, whose other keys the viewer still reads. */
function oldViewer(url: URL): string {
  const pairs = queryPairs(url.search);
  const name = url.searchParams.get("name");
  const rest = pairs.filter(({ key }) => key !== "name");
  return name
    ? withQuery(`/studio/${encodeURIComponent(name)}`, rest)
    : withQuery("/studio", rest);
}

const OLD_URLS: ReadonlyMap<string, (url: URL) => string> = new Map([
  ["/mockups", oldList],
  ["/mockups/new", (url) => withQuery("/studio/new", queryPairs(url.search))],
  ["/mockup", oldViewer],
]);

/**
 * Whether this dashboard serves the Studio, which exists in development
 * alone: the dashboard `ajs dms dev` serves, which sets `DMS_DEV`. Elsewhere
 * the old paths stay free for the app's own pages.
 */
export function servesStudio(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return environment.DMS_DEV === "true";
}

/** The paths of the Studio's old URLs, which answer a permanent redirect. */
export const OLD_STUDIO_PATHS: readonly string[] = [...OLD_URLS.keys()];

/**
 * Where the old URL `url` of a Studio page now lives: `/mockups` is
 * `/studio`, `/mockups/new` is `/studio/new` and `/mockup?name=x` is
 * `/studio/x`, each with its query as it was written. `/mockups?new=1` is
 * `/studio/new` and carries only `title` and `description`. Undefined for any
 * other path.
 */
export function studioLocation(url: URL): string | undefined {
  return OLD_URLS.get(url.pathname)?.(url);
}

/** `GET` of an old Studio URL: on to its new place for good. */
export function studioRedirect(event: DmsServerEvent): Response {
  const location = studioLocation(event.url);
  return location === undefined
    ? new Response(null, { status: NOT_FOUND })
    : new Response(null, {
        status: PERMANENT_REDIRECT,
        headers: { location },
      });
}
