import {
  FIXTURES_ONLY_QUERY,
  MOCKUP_PAGE_FRAME_QUERY,
} from "./previewFixturesOnly";

/** The query `/dms-preview` reads its first state from. */
export const STATE_QUERY = "state";

/** The parameters the preview reads itself, which a page's query never replaces. */
const PREVIEW_QUERY_KEYS: ReadonlySet<string> = new Set([
  STATE_QUERY,
  FIXTURES_ONLY_QUERY,
  MOCKUP_PAGE_FRAME_QUERY,
]);

type QueryValue = string | null | readonly (string | null)[];

type RouteQuery = Readonly<Record<string, QueryValue | undefined>>;

/**
 * The query `/dms-preview` takes so its blocks read `page`, the query of the
 * page they are drawn on, from the route as a page's blocks do: the preview's
 * own parameters, then each of `page`'s. Undefined when `current` holds that
 * already, so the route is replaced only when the page's query changes.
 */
export function previewRouteQuery(
  current: RouteQuery,
  page: Readonly<Record<string, string>> | undefined,
): Record<string, QueryValue> | undefined {
  const held = new Map(
    Object.entries(current).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, value] as const],
    ),
  );
  const next = new Map<string, QueryValue>();
  for (const [key, value] of held) {
    if (PREVIEW_QUERY_KEYS.has(key)) next.set(key, value);
  }
  for (const [key, value] of Object.entries(page ?? {})) {
    if (!PREVIEW_QUERY_KEYS.has(key)) next.set(key, value);
  }
  const same =
    held.size === next.size &&
    [...next].every(([key, value]) => held.get(key) === value);
  return same ? undefined : Object.fromEntries(next);
}
