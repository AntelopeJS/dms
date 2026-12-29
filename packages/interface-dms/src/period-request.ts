import {
  HTTPResult,
  type RequestContext,
  SetParameterProvider,
} from "@antelopejs/interface-api";
import { MakeParameterAndPropertyDecorator } from "@antelopejs/interface-core/decorators";
import { isExistingInstant } from "./base/internal/calendar-time";
import {
  PERIOD_COMPARISONS,
  PERIOD_PRESETS,
  type PeriodComparison,
  type PeriodPreset,
} from "./base/period-selector";
import { isString } from "./utils/internal/type-check";

/** Two instants, both included. */
export interface PeriodWindow {
  readonly from: Date;
  readonly to: Date;
}

/**
 * The period a `PeriodSelector` sent with a block's request (a `KpiCard`, a
 * `ChartCard`, any block naming its `periodScope`), read by
 * {@link readPeriodRequest} or the {@link Period} decorator.
 *
 * The selector resolves its preset in the browser, in the browser's time
 * zone, and sends the windows as instants: the route reads those windows, and
 * never resolves a preset again, so its figures cover the days the reader
 * sees.
 */
export interface PeriodRequest {
  /** The preset the reader picked; absent when the request names none. */
  readonly preset?: PeriodPreset;
  /** The window shown. Absent for `all`, which has no bounds. */
  readonly range?: PeriodWindow;
  /**
   * The window compared with: the period before, the same days a year
   * before, or a custom one, as `comparison` says. Absent when the reader
   * compares with nothing, and for `all`, which has nothing to compare with.
   */
  readonly compare?: PeriodWindow;
  /**
   * The comparison `compare` comes from. `none` exactly when `compare` is
   * absent, as a `KpiCard` hides its comparison exactly then.
   */
  readonly comparison: PeriodComparison;
  /**
   * The IANA time zone the browser resolved the period in, sent with its
   * bounds. A request without bounds, or that names a zone the server does
   * not know, gives the zone of the cookie the dashboard writes; absent when
   * the cookie names none either. A route that groups by calendar day groups
   * in it.
   */
  readonly timeZone?: string;
}

const HTTP_BAD_REQUEST = 400;
const TIME_ZONE_COOKIE = "dms-time-zone";
const TIME_ZONE_KEY = "timeZone";
const COOKIE_SEPARATOR = ";";
const COOKIE_ASSIGNMENT = "=";

/** The params each `$dms.refusals.period` key fills its sentence with. */
interface PeriodRefusalParams {
  not_an_instant: { name: string; text: string };
  bound_missing: { sent: string; missing: string };
  bounds_reversed: { from: string; to: string };
  unknown_preset: { preset: string; presets: string };
  unknown_comparison: { comparison: string; comparisons: string };
  none_with_window: undefined;
  all_with_bounds: undefined;
  all_with_comparison: undefined;
  preset_without_bounds: { preset: string };
}

function refuse<Key extends keyof PeriodRefusalParams>(
  key: Key,
  params: PeriodRefusalParams[Key],
): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, {
    message: `$dms.refusals.period.${key}`,
    params,
  });
}

function isOneOf<T extends string>(
  values: readonly T[],
  value: string,
): value is T {
  return values.some((entry) => entry === value);
}

function readInstant(query: URLSearchParams, key: string): Date | undefined {
  const text = query.get(key);
  if (text === null) return undefined;
  if (!isExistingInstant(text)) {
    refuse("not_an_instant", { name: key, text });
  }
  return new Date(text);
}

function readWindow(
  query: URLSearchParams,
  fromKey: string,
  toKey: string,
): PeriodWindow | undefined {
  const from = readInstant(query, fromKey);
  const to = readInstant(query, toKey);
  if (!from && !to) return undefined;
  if (!from || !to) {
    refuse("bound_missing", {
      sent: from ? fromKey : toKey,
      missing: from ? toKey : fromKey,
    });
  }
  if (from.getTime() > to.getTime()) {
    refuse("bounds_reversed", { from: fromKey, to: toKey });
  }
  return { from, to };
}

function readPreset(query: URLSearchParams): PeriodPreset | undefined {
  const text = query.get("preset");
  if (text === null) return undefined;
  if (!isOneOf(PERIOD_PRESETS, text)) {
    refuse("unknown_preset", {
      preset: text,
      presets: PERIOD_PRESETS.join(", "),
    });
  }
  return text;
}

function readComparison(
  query: URLSearchParams,
  compare: PeriodWindow | undefined,
): PeriodComparison {
  const text = query.get("comparison");
  if (text !== null && !isOneOf(PERIOD_COMPARISONS, text)) {
    refuse("unknown_comparison", {
      comparison: text,
      comparisons: PERIOD_COMPARISONS.join(", "),
    });
  }
  if (!compare) return "none";
  if (text === "none") {
    refuse("none_with_window", undefined);
  }
  return text ?? "custom";
}

function checkPresetBounds(
  preset: PeriodPreset | undefined,
  range: PeriodWindow | undefined,
  compare: PeriodWindow | undefined,
): void {
  if (preset === "all" && range) {
    refuse("all_with_bounds", undefined);
  }
  if (preset === "all" && compare) {
    refuse("all_with_comparison", undefined);
  }
  if (preset && preset !== "all" && !range) {
    refuse("preset_without_bounds", { preset });
  }
}

function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The cookie's text: the dashboard writes it URI-encoded JSON (`%22Europe%2FBrussels%22`). */
function decodedCookie(value: string): string | undefined {
  try {
    const text = decodeURIComponent(value);
    if (!text.startsWith('"')) return text;
    const parsed: unknown = JSON.parse(text);
    return isString(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function readCookieTimeZone(cookie: string | undefined): string | undefined {
  if (!cookie) return undefined;
  for (const pair of cookie.split(COOKIE_SEPARATOR)) {
    const at = pair.indexOf(COOKIE_ASSIGNMENT);
    if (at === -1 || pair.slice(0, at).trim() !== TIME_ZONE_COOKIE) continue;
    const zone = decodedCookie(pair.slice(at + 1).trim());
    return zone && isKnownTimeZone(zone) ? zone : undefined;
  }
  return undefined;
}

function readTimeZone(
  query: URLSearchParams,
  cookie: string | undefined,
): string | undefined {
  const sent = query.get(TIME_ZONE_KEY);
  return sent && isKnownTimeZone(sent) ? sent : readCookieTimeZone(cookie);
}

/**
 * The period a `PeriodSelector` sent with the request: the query parameters
 * `from`, `to`, `timeZone`, `compareFrom`, `compareTo`, `preset` and
 * `comparison` its blocks add to their `fetchUrl`. A request with none of them
 * reads as `all` with no comparison.
 *
 * @param context The request context (`@Context()` in a controller)
 * @returns The period, its windows as `Date`s
 * @throws HTTPResult 400, whose `$dms.refusals.period` key and params name
 * the fault, when a bound is not an ISO instant, a window lacks a bound or
 * ends before it starts, a preset or a comparison is unknown, or the
 * parameters contradict each other (`all` with bounds or a comparison
 * window, a preset without bounds, `none` with a window)
 */
export function readPeriodRequest(
  context: Pick<RequestContext, "url" | "rawRequest">,
): PeriodRequest {
  const query = context.url.searchParams;
  const range = readWindow(query, "from", "to");
  const compare = readWindow(query, "compareFrom", "compareTo");
  const preset = readPreset(query);
  checkPresetBounds(preset, range, compare);
  const comparison = readComparison(query, compare);
  const timeZone = readTimeZone(query, context.rawRequest.headers.cookie);
  return {
    ...(preset && { preset }),
    ...(range && { range }),
    ...(compare && { compare }),
    comparison,
    ...(timeZone && { timeZone }),
  };
}

/**
 * Parameter decorator handing a route the {@link PeriodRequest} its
 * `PeriodSelector` sent, through {@link readPeriodRequest}: a malformed
 * period answers 400 before the route runs.
 *
 * ```ts
 * @Get("kpi/revenue")
 * revenue(@Period() period: PeriodRequest) { ... }
 * ```
 */
export const Period = MakeParameterAndPropertyDecorator(
  (target, key, index) => {
    SetParameterProvider(target, key, index, readPeriodRequest);
  },
);
