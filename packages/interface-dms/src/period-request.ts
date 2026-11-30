import {
  HTTPResult,
  type RequestContext,
  SetParameterProvider,
} from "@antelopejs/interface-api";
import { MakeParameterAndPropertyDecorator } from "@antelopejs/interface-core/decorators";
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
   * The IANA time zone the browser resolved the period in, from the cookie
   * the dashboard writes; absent before the dashboard has written it, or
   * when the server does not know the zone. A route that groups by
   * calendar day groups in it.
   */
  readonly timeZone?: string;
}

const HTTP_BAD_REQUEST = 400;
const TIME_ZONE_COOKIE = "dms-time-zone";
const COOKIE_SEPARATOR = ";";
const COOKIE_ASSIGNMENT = "=";

/** An instant as `Date.toISOString` writes it, or with an explicit offset. */
const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function refuse(sentence: string): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, sentence);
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
  const time = ISO_INSTANT.test(text) ? Date.parse(text) : Number.NaN;
  if (Number.isNaN(time)) {
    refuse(
      `The period's "${key}" must be an ISO instant such as 2026-10-01T00:00:00.000Z, not "${text}".`,
    );
  }
  return new Date(time);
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
    refuse(
      `The period sends "${from ? fromKey : toKey}" without "${from ? toKey : fromKey}": a window needs both.`,
    );
  }
  if (from.getTime() > to.getTime()) {
    refuse(`The period's "${fromKey}" falls after its "${toKey}".`);
  }
  return { from, to };
}

function readPreset(query: URLSearchParams): PeriodPreset | undefined {
  const text = query.get("preset");
  if (text === null) return undefined;
  if (!isOneOf(PERIOD_PRESETS, text)) {
    refuse(
      `The period names the preset "${text}", which is none of ${PERIOD_PRESETS.join(", ")}.`,
    );
  }
  return text;
}

function readComparison(
  query: URLSearchParams,
  compare: PeriodWindow | undefined,
): PeriodComparison {
  const text = query.get("comparison");
  if (text !== null && !isOneOf(PERIOD_COMPARISONS, text)) {
    refuse(
      `The period names the comparison "${text}", which is none of ${PERIOD_COMPARISONS.join(", ")}.`,
    );
  }
  if (!compare) return "none";
  if (text === "none") {
    refuse(
      `The period compares with nothing but sends "compareFrom" and "compareTo".`,
    );
  }
  return text ?? "custom";
}

function checkPresetBounds(
  preset: PeriodPreset | undefined,
  range: PeriodWindow | undefined,
): void {
  if (preset === "all" && range) {
    refuse(`The period "all" has no bounds, but it sends "from" and "to".`);
  }
  if (preset && preset !== "all" && !range) {
    refuse(
      `The period "${preset}" sends no "from" and "to": the selector sends the window it resolved.`,
    );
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

function readTimeZone(cookie: string | undefined): string | undefined {
  if (!cookie) return undefined;
  for (const pair of cookie.split(COOKIE_SEPARATOR)) {
    const at = pair.indexOf(COOKIE_ASSIGNMENT);
    if (at === -1 || pair.slice(0, at).trim() !== TIME_ZONE_COOKIE) continue;
    const zone = decodedCookie(pair.slice(at + 1).trim());
    return zone && isKnownTimeZone(zone) ? zone : undefined;
  }
  return undefined;
}

/**
 * The period a `PeriodSelector` sent with the request: the query parameters
 * `from`, `to`, `compareFrom`, `compareTo`, `preset` and `comparison` its
 * blocks add to their `fetchUrl`, and the browser's time zone. A request
 * with none of them reads as `all` with no comparison.
 *
 * @param context The request context (`@Context()` in a controller)
 * @returns The period, its windows as `Date`s
 * @throws HTTPResult 400, with a sentence naming the fault, when a bound is
 * not an ISO instant, a window lacks a bound or ends before it starts, a
 * preset or a comparison is unknown, or the parameters contradict each
 * other (`all` with bounds, a preset without them, `none` with a window)
 */
export function readPeriodRequest(
  context: Pick<RequestContext, "url" | "rawRequest">,
): PeriodRequest {
  const query = context.url.searchParams;
  const range = readWindow(query, "from", "to");
  const compare = readWindow(query, "compareFrom", "compareTo");
  const preset = readPreset(query);
  checkPresetBounds(preset, range);
  const comparison = readComparison(query, compare);
  const timeZone = readTimeZone(context.rawRequest.headers.cookie);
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
