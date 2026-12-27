/**
 * Turning the points a generated query answers into what a block reads.
 *
 * A calculation answers one thing — a measure per group — while the blocks that
 * read it want different arrangements of it: a chart wants the points, a card
 * wants a headline figure above them, a ranked list wants entries. Rather than
 * teach the generator to write each arrangement into every route, a route hands
 * its points to one of these and returns the result.
 *
 * That keeps a generated route to a single expression, which is what lets the
 * builder go on reading its own code back.
 *
 * Nothing here invents a figure it was not given: an absent measure stays absent
 * all the way to the block, because a fabricated zero reads exactly like a
 * measured one.
 *
 * @packageDocumentation
 */
import type { ChartSeries } from "./chart";
import { headline, measuredValues } from "./internal/query-response";
import { bucketLabel } from "./internal/series-bucket";
import { isNumber } from "../utils/internal/type-check";

/** One measured group: what it is, and what was measured. */
export interface SeriesPoint {
  /** The key of the group: a value, or the stamp of a {@link SeriesBucket}. */
  x: number | string;
  /** Null for a group the calculation found nothing to measure in. */
  y: number | null;
}

/**
 * The period a query grouped a date field into. Its groups are keyed by a period
 * stamp: the year (2026), the quarter (20263), the month (202608), the day
 * (20260801) or the week, stamped by its Monday as the days since 1970-01-01
 * (20668 for the week of Aug 3, 2026).
 */
export type SeriesBucket = "day" | "week" | "month" | "quarter" | "year";

/**
 * How the headline figure is taken from the points. `count` and `sum` add the
 * groups up. `avg` is the average of the group averages, which is not the
 * average over all the rows when the groups differ in size.
 */
export type SeriesMeasure = "count" | "sum" | "avg" | "min" | "max";

/** What {@link chartCardData}, {@link kpiCardData} and {@link topListData} are told about the points. */
export interface SeriesOptions {
  /** What the query measured per group. */
  measure: SeriesMeasure;
  /**
   * What a legend and a tooltip call the series. The caller is expected to supply
   * one a reader recognizes — the builder derives it from the measured field —
   * because all that is left to name a series by is the measure's own word.
   */
  label?: string;
  /**
   * The period the points are bucketed into, when the query grouped a date field.
   * A chart's axis, a tooltip and a ranked entry then read "Aug 2026" where the
   * key is the stamp 202608. Without it a key is passed on as it came.
   */
  bucket?: SeriesBucket;
  /** The same calculation over the preceding period, when one was asked for. */
  previous?: SeriesPoint[];
}

/**
 * A calculation that answers one figure once run: the `count()` or `sum(...)` a
 * model method returns.
 */
export interface FigureQuery {
  /** Null or absent when there was nothing to measure, as a sum over no rows may answer. */
  run(): Promise<number | null | undefined>;
}

/** What {@link percentOf} answers once run. */
export interface PercentQuery {
  /** A percentage, 25 for a quarter; null when no share can be stated. */
  run(): Promise<number | null>;
}

/** What {@link kpiValueData} is told about the figure it presents. */
export interface KpiValueOptions {
  /**
   * The same calculation over the preceding period; null when it measured nothing,
   * absent when the request asked for no comparison.
   */
  previous?: number | null;
}

/** A figure alongside the one before it, and the share between them. */
export interface ComparedFigure {
  /** Absent when the preceding period measured nothing to compare against. */
  previousValue?: number;
  /**
   * The change in percent, as every card reads a `delta`: 12.5 for 100 to
   * 112.5, not the 0.125 ratio. Its sign is the direction the figure moved: a
   * loss that shrinks from -100 to -50 is a rise of 50.
   *
   * Absent when no share can be stated, which includes a preceding zero: growth
   * away from nothing is unbounded, so 0 to 100 carries no variation at all.
   * Blocks show none in that case rather than a stand-in for one. Written down
   * because consumers depend on it, not left to be discovered.
   */
  delta?: number;
}

/** What `chartCardData` hands a `ChartCard`: its figure and the series it draws. */
export interface ChartCardData extends ComparedFigure {
  /** Absent when no group was measured; see `headline`. */
  value?: number;
  /** One series, holding every point. */
  series: ChartSeries[];
  /** The preceding period's points. Absent when `previous` holds none. */
  comparisonSeries?: ChartSeries[];
}

/** What `kpiCardData` hands a `KpiCard`: its figure and the sparkline behind it. */
export interface KpiCardData extends ComparedFigure {
  /** Absent when no group was measured; see `headline`. */
  value?: number;
  /** The measured groups in order. Absent under two of them. */
  sparkline?: number[];
}

/** One group of a `TopListCard`, with its change over the preceding period. */
export interface TopListEntry {
  /** The key of the group, as the query answered it. */
  id: string | number;
  /** The group's key as a person reads it: "Aug 2026" for the stamp 202608. */
  title: string;
  value: number;
  /**
   * The change in percent. Absent when the preceding period measured nothing for
   * the group, or measured a zero the figure moved away from.
   */
  delta?: number | null;
}

/** What `topListData` hands a `TopListCard`: one entry per measured group, in the order of the points. */
export interface TopListData {
  items: TopListEntry[];
}

const MS_PER_DAY = 86_400_000;

/**
 * The window a time bucket's key can fall in. Read as milliseconds, a group key
 * outside it is a quantity or an identifier rather than an instant.
 */
const BUCKET_EPOCH_FIRST = Date.UTC(2000, 0, 1);
const BUCKET_EPOCH_LAST = Date.UTC(2100, 0, 1);

const ISO_DATE_END = 10;
const ISO_MINUTE_END = 16;

const PERCENT_SCALE = 100;

/** The share, in percent, a figure gained or lost against the one before it. */
function variation(current: number, previous: number): number | undefined {
  if (previous === 0) {
    return current === 0 ? 0 : undefined;
  }
  return ((current - previous) / Math.abs(previous)) * PERCENT_SCALE;
}

/** Fill in the figure before this one and the share it moved, when there is one. */
function compareWith(
  target: ComparedFigure,
  value: number | undefined,
  previousValue: number | undefined,
): void {
  if (previousValue === undefined) {
    return;
  }
  target.previousValue = previousValue;
  if (value === undefined) {
    return;
  }
  const delta = variation(value, previousValue);
  if (delta !== undefined) {
    target.delta = delta;
  }
}

function addComparison(
  target: ComparedFigure,
  value: number | undefined,
  options: SeriesOptions,
): void {
  if (options.previous) {
    compareWith(target, value, headline(options.previous, options.measure));
  }
}

/** Whether a calculation measured a figure, as opposed to nothing or something that is not one. */
function isMeasured(figure: number | null | undefined): figure is number {
  return isNumber(figure) && Number.isFinite(figure);
}

/**
 * The points as the one named series a chart draws.
 *
 * A chart reads `{ name, data }` and indexes into `data`; handed the bare points
 * it takes each of them for a series with nothing in it and draws an empty
 * canvas, without an error anywhere to say why.
 */
function chartSeries(
  points: SeriesPoint[],
  name: string,
  bucket?: SeriesBucket,
): ChartSeries[] {
  const data = bucket
    ? points.map((point) => ({ ...point, x: bucketLabel(point.x, bucket) }))
    : points;
  return [{ name, data }];
}

/** Points as a chart card reads them: a figure, its series, and its variation. */
export function chartCardData(
  points: SeriesPoint[],
  options: SeriesOptions,
): ChartCardData {
  const name = options.label ?? options.measure;
  const data: ChartCardData = {
    series: chartSeries(points, name, options.bucket),
  };
  const value = headline(points, options.measure);
  if (value !== undefined) {
    data.value = value;
  }
  addComparison(data, value, options);
  if (options.previous && options.previous.length > 0) {
    data.comparisonSeries = chartSeries(options.previous, name, options.bucket);
  }
  return data;
}

/**
 * Points as a KPI card reads them: one figure, and the points as its sparkline.
 *
 * The card draws the trend behind the number from the same calculation, so a KPI
 * grouped over time costs no more than one without.
 */
export function kpiCardData(
  points: SeriesPoint[],
  options: SeriesOptions,
): KpiCardData {
  const data: KpiCardData = {};
  const value = headline(points, options.measure);
  if (value !== undefined) {
    data.value = value;
  }
  addComparison(data, value, options);
  const values = measuredValues(points);
  if (values.length > 1) {
    data.sparkline = values;
  }
  return data;
}

/**
 * A group's key as a person reads it.
 *
 * A time bucket arrives as epoch milliseconds, and a row titled `1772409600000`
 * names nothing. A bucket that lands on a UTC midnight — which every day, month
 * and year bucket does — is named by its date alone, since the zeroes below it
 * carry no information.
 */
function groupTitle(key: number | string, bucket?: SeriesBucket): string {
  const labelled = bucket ? bucketLabel(key, bucket) : key;
  if (labelled !== key) {
    return String(labelled);
  }
  if (
    !isNumber(key) ||
    !Number.isInteger(key) ||
    key < BUCKET_EPOCH_FIRST ||
    key > BUCKET_EPOCH_LAST
  ) {
    return String(key);
  }
  const instant = new Date(key).toISOString();
  return key % MS_PER_DAY === 0
    ? instant.slice(0, ISO_DATE_END)
    : instant.slice(0, ISO_MINUTE_END).replace("T", " ");
}

function measuredByGroup(points: SeriesPoint[]): Map<string, number> {
  const byGroup = new Map<string, number>();
  for (const point of points) {
    if (point.y !== null) {
      byGroup.set(String(point.x), point.y);
    }
  }
  return byGroup;
}

function topListEntry(
  point: SeriesPoint,
  value: number,
  before: Map<string, number>,
  bucket?: SeriesBucket,
): TopListEntry {
  const entry: TopListEntry = {
    id: point.x,
    title: groupTitle(point.x, bucket),
    value,
  };
  const previous = before.get(String(point.x));
  const delta = previous === undefined ? undefined : variation(value, previous);
  if (delta !== undefined) {
    entry.delta = delta;
  }
  return entry;
}

/**
 * Points as a ranked list reads them, each group an entry.
 *
 * A group with nothing measured in it has no place in a ranking: entered as a
 * zero it would outrank every real loss, so it is left out.
 */
export function topListData(
  points: SeriesPoint[],
  options: SeriesOptions,
): TopListData {
  const before = measuredByGroup(options.previous ?? []);
  return {
    items: points.flatMap((point) =>
      point.y === null
        ? []
        : [topListEntry(point, point.y, before, options.bucket)],
    ),
  };
}

/**
 * One figure over another, as a percentage: 25 for a quarter, in the percent units
 * a `KpiCard` with `valueFormat: "percent"` reads and shows as 25 %, and the units
 * a `delta` is stated in.
 *
 * Both calculations run together and answer nothing until `run` is called. The
 * answer is null when no share can be stated: a denominator of 0, or a side that
 * measured nothing or measured something that is not a figure. A numerator of 0
 * over measured rows stays 0, because that is a measured share, and null is
 * what a block shows as absent.
 *
 * The change of a percentage over the preceding period is the relative change of
 * the percentage, as every `delta` is: 50 % falling to 25 % is a delta of -50, not
 * the -25 points it moved.
 */
export function percentOf(
  numerator: FigureQuery,
  denominator: FigureQuery,
): PercentQuery {
  return {
    async run() {
      const [top, bottom] = await Promise.all([
        numerator.run(),
        denominator.run(),
      ]);
      return isMeasured(top) && isMeasured(bottom) && bottom !== 0
        ? (top * PERCENT_SCALE) / bottom
        : null;
    },
  };
}

/**
 * One figure as a KPI card reads it, alongside the same figure over the preceding
 * period when a comparison was asked for. The change is stated as `kpiCardData`
 * states it, in percent, and is absent from a preceding zero. It is the relative
 * change of the figure whatever the figure measures, so for a {@link percentOf}
 * answer going from 50 to 25 it is -50, not the 25 points the percentage lost.
 *
 * A null figure leaves `value` out of the response rather than writing a zero, and
 * a preceding period that measured nothing leaves out the comparison with it.
 */
export function kpiValueData(
  value: number | null,
  options: KpiValueOptions = {},
): KpiCardData {
  const data: KpiCardData = {};
  const figure = isMeasured(value) ? value : undefined;
  if (figure !== undefined) {
    data.value = figure;
  }
  const { previous } = options;
  compareWith(data, figure, isMeasured(previous) ? previous : undefined);
  return data;
}
