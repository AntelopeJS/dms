import { isObject, isString } from "../../../../dms-core/app/utils/type-check";
import { MOCKUP_ROUTES, SITE_API_ROUTES } from "./previewFixturesOnly";
import { startsWithUrlToken, withEmptyTokens } from "./urlVariables";

const RELATIVE_PATH_PATTERN = /^\/(?![/\\])\P{Cc}*$/u;
const SAFE_METHODS = new Set(["GET", "HEAD"]);
const FRAME_ORIGIN = "http://frame.invalid";

/** The issue a refused option is reported as. */
type RefusedOptionIssue = "unsafe_url" | "unsafe_method";

/** A rule an option of a node must pass: on the keys `key` matches, a value `isAllowed` accepts. */
export interface OptionRule {
  issue: RefusedOptionIssue;
  /** Matches the option keys the rule applies to. */
  key: RegExp;
  isAllowed: (value: string) => boolean;
}

function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}

/**
 * A URL a block may fetch from the preview: a path of this site. Anything
 * with a scheme or a host (`https://…`, `//host/…`, `/\host`) would let an
 * embedding page make the preview call out with the visitor's cookies. So
 * would a control character, which the browser drops from the URL, and a token
 * between two slashes, once its value is empty.
 */
export function isRelativePath(url: string): boolean {
  return [url, withEmptyTokens(url)].every((read) =>
    RELATIVE_PATH_PATTERN.test(read),
  );
}

/** A method a block may load with: it reads, so loading the page changes nothing. */
export function isReadMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

/**
 * Whether `url`, a path of this site, reaches a route of the site's API that
 * is not the mockup's own, as the browser resolves it: dot segments and
 * percent-encoding applied, so `/api/mockup/../users` and `/%61pi/users` are
 * the `/api/users` they request. A URL that does not parse reaches it.
 */
export function reachesSiteApi(url: string): boolean {
  try {
    const decoded = decodeURIComponent(new URL(url, FRAME_ORIGIN).pathname);
    const { pathname } = new URL(decoded, FRAME_ORIGIN);
    return (
      !pathname.startsWith(MOCKUP_ROUTES) &&
      SITE_API_ROUTES.some((route) => pathname.startsWith(route))
    );
  } catch {
    return true;
  }
}

function urlRule(isAllowed: (url: string) => boolean): OptionRule {
  return { issue: "unsafe_url", key: /(url|^location)$/i, isAllowed };
}

/**
 * What a tree an embedding page hands over may not make the preview do with
 * the visitor's session: call another site, or write on load (`fetchUrl`
 * read with `POST`). What a user action writes (a form's submit) is held at
 * the request, by the admission of the tree it is drawn from.
 */
function optionRules(isUrlAllowed: (url: string) => boolean): OptionRule[] {
  return [
    urlRule(isUrlAllowed),
    { issue: "unsafe_method", key: /urlmethod$/i, isAllowed: isReadMethod },
  ];
}

/** The rules of a node the spec or an embedding page writes: relative paths, read on load. */
export const OPTION_RULES: readonly OptionRule[] = optionRules(isRelativePath);

/** The rules of such a node in a fixtures-only frame, which also keeps it off the routes of the site's API but the mockup's own. */
export const FIXTURES_OPTION_RULES: readonly OptionRule[] = optionRules(
  (url) => isRelativePath(url) && !reachesSiteApi(url),
);

/**
 * The rules of a real block of a registered page: the URLs it may read are the
 * relative paths of its page and its module, and the templates its block fills
 * per row or per route (`{{row.invoiceUrl}}`), which start with a token and so
 * name no foreign address themselves. A foreign literal stays refused. It loads
 * with the method its page declares, as on the real page: a list read with
 * `POST`, as the members table is.
 */
export const LIVE_OPTION_RULES: readonly OptionRule[] = [
  urlRule((url) => isRelativePath(url) || startsWithUrlToken(url)),
];

/** An option value the preview refuses, with the rule refusing it. */
export interface RefusedOption {
  issue: RefusedOptionIssue;
  value: string;
}

function refuseEntry(
  key: string,
  entry: Parameters<typeof isString>[0],
  rules: readonly OptionRule[],
): RefusedOption | undefined {
  if (!isString(entry) || entry === "") return undefined;
  const rule = rules.find(
    (candidate) => candidate.key.test(key) && !candidate.isAllowed(entry),
  );
  return rule ? { issue: rule.issue, value: entry } : undefined;
}

/**
 * The first option, at any depth, a rule of `rules` refuses: {@link OPTION_RULES}
 * by default. An array is read under the key it sits under, so each of its
 * strings is held to the rule its key matches: `fetchUrl: ["https://host"]`
 * is refused as `fetchUrl: "https://host"` is, while a list of relative paths
 * is kept.
 */
export function findRefusedOption(
  value: Parameters<typeof isRecord>[0],
  rules: readonly OptionRule[] = OPTION_RULES,
  key = "",
): RefusedOption | undefined {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const refused =
        refuseEntry(key, entry, rules) ?? findRefusedOption(entry, rules, key);
      if (refused) return refused;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const [entryKey, entry] of Object.entries(value)) {
    const refused =
      refuseEntry(entryKey, entry, rules) ??
      findRefusedOption(entry, rules, entryKey);
    if (refused) return refused;
  }
  return undefined;
}
