import type { RouteCall, RouteRecord } from "./inventory";

const PARAM_PREFIX = ":";
const LITERAL_POINTS = 2;
const PARAM_POINTS = 1;
const TOKEN = /\{\{[^}]*\}\}/g;
const WILDCARD_SEGMENT = "\u0000";

function segmentsOf(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "");
}

/** The segments of a declared URL, its query and fragment dropped and each `{{ token }}` a wildcard. */
function declaredSegments(url: string): string[] | undefined {
  if (!url.startsWith("/")) return undefined;
  const [path = ""] = url.split(/[?#]/, 1);
  return segmentsOf(path.replace(TOKEN, WILDCARD_SEGMENT));
}

/**
 * How well a route's segments fit the URL's, `undefined` when they do not: a
 * literal must equal, a `:param` takes any segment, a wildcard takes a
 * `:param` or a literal. A literal on both sides scores most, a wildcard on a
 * `:param` next, so a token standing for an id prefers the `:id` route.
 */
function scoreOf(
  route: readonly string[],
  declared: readonly string[],
): number | undefined {
  if (route.length !== declared.length) return undefined;
  let score = 0;
  for (const [index, segment] of route.entries()) {
    const wanted = declared[index];
    if (segment.startsWith(PARAM_PREFIX)) {
      score += wanted === WILDCARD_SEGMENT ? PARAM_POINTS : 0;
    } else if (wanted === segment) {
      score += LITERAL_POINTS;
    } else if (wanted !== WILDCARD_SEGMENT) {
      return undefined;
    }
  }
  return score;
}

/**
 * The route a block or an action calls, `undefined` when the URL is not a
 * path or no registered route of that method fits it.
 */
export function matchRoute(
  routes: readonly RouteRecord[],
  call: RouteCall,
): RouteRecord | undefined {
  const declared = declaredSegments(call.url);
  if (declared === undefined) return undefined;
  const method = call.method.toUpperCase();
  let best: { route: RouteRecord; score: number } | undefined;
  for (const route of routes) {
    if (route.method !== method) continue;
    const score = scoreOf(segmentsOf(route.location), declared);
    if (score !== undefined && (!best || score > best.score)) {
      best = { route, score };
    }
  }
  return best?.route;
}
