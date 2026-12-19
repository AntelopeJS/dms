import type {
  CalendarDay,
  CalendarDayKey,
  CalendarOccurrence,
} from "./calendarModel";
import {
  MINUTES_PER_DAY,
  MINUTE_MS,
  addDays,
  daysBetween,
} from "./calendarTime";
import { packLanes } from "./calendarMonthLayout";
import { shiftShownDay } from "./calendarRange";
import type { CalendarGridColumnModel } from "./calendarTimeGridParts";

/** What the grid reads of something placed: an occurrence or a drag preview. */
export type CalendarPlacedSpan = Pick<
  CalendarOccurrence,
  | "start"
  | "end"
  | "allDay"
  | "startDay"
  | "endDay"
  | "startMinutes"
  | "endMinutes"
>;

/** A timed piece of a span inside one column. */
export interface CalendarTimedSegment<
  T extends CalendarPlacedSpan = CalendarOccurrence,
> {
  occurrence: T;
  top: number;
  bottom: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

/**
 * A timed event of a whole wall-clock day or more goes to the all-day row,
 * as a bar: 00:00 to 00:00 the next day, though the DST day lasts 23 h;
 * 00:00 to 23:00 on the 25 h day stays a block.
 */
export function isAllDayRowItem(span: CalendarPlacedSpan): boolean {
  if (span.allDay) return true;
  const endsAtMidnight = span.endMinutes === 0 && span.end > span.start;
  const endDay = endsAtMidnight ? addDays(span.endDay, 1) : span.endDay;
  const wallMinutes =
    daysBetween(span.startDay, endDay) * MINUTES_PER_DAY +
    span.endMinutes -
    span.startMinutes;
  return wallMinutes >= MINUTES_PER_DAY;
}

/** The span covers the day. */
export function onDay(span: CalendarPlacedSpan, day: CalendarDay): boolean {
  return span.startDay <= day.key && span.endDay >= day.key;
}

/**
 * The piece of a timed span drawn in a day's column, clipped to `dayStart` –
 * `dayEnd`; an event wholly outside them keeps a sliver at the edge. Wall
 * minutes are used, so a 25 h DST day draws its repeated hour once; a piece
 * the repeat would flatten takes its real length instead.
 */
export function timedSegment<T extends CalendarPlacedSpan>(
  span: T,
  day: CalendarDay,
  dayStart: number,
  dayEnd: number,
  minMinutes: number,
): CalendarTimedSegment<T> | null {
  if (isAllDayRowItem(span) || !onDay(span, day)) return null;
  const key = day.key;
  const from = span.startDay === key ? span.startMinutes : 0;
  let to =
    span.endDay === key && span.endMinutes > 0
      ? span.endMinutes
      : MINUTES_PER_DAY;
  if (span.end <= span.start) to = from;
  else if (span.startDay === span.endDay && to <= from) {
    to = Math.min(MINUTES_PER_DAY, from + (span.end - span.start) / MINUTE_MS);
  }
  if (to < from) return null;
  const top = Math.min(Math.max(from, dayStart), dayEnd - minMinutes);
  const bottom = Math.max(Math.min(to, dayEnd), top + minMinutes);
  return {
    occurrence: span,
    top,
    bottom,
    clippedStart: from < dayStart || span.startDay < key,
    clippedEnd: to > dayEnd || span.endDay > key,
  };
}

/** Overlapping events side by side (each narrower) or stacked with an offset. */
export type CalendarOverlap = "columns" | "stack";

/** How the time grids lay overlapping events out. */
export const DEFAULT_OVERLAP: CalendarOverlap = "columns";

/** Where a piece sits across its column: fractions of the column's width. */
export interface CalendarOverlapBox {
  left: number;
  width: number;
  /** Stacking order (later, deeper events on top). */
  z: number;
  /** `stack`: the level of the piece, and how many levels its stack has. */
  level?: number;
  depth?: number;
}

/** What the overlap layout reads of a piece. */
export interface CalendarOverlapItem {
  key: string;
  top: number;
  bottom: number;
}

const STACK_STEP = 0.25;
const STACK_MAX_INDENT = 0.6;

const byStart = (a: CalendarOverlapItem, b: CalendarOverlapItem) =>
  a.top - b.top ||
  b.bottom - b.top - (a.bottom - a.top) ||
  a.key.localeCompare(b.key);

const overlaps = (a: CalendarOverlapItem, b: CalendarOverlapItem) =>
  a.top < b.bottom && b.top < a.bottom;

function clusters(items: CalendarOverlapItem[]): CalendarOverlapItem[][] {
  const groups: CalendarOverlapItem[][] = [];
  let group: CalendarOverlapItem[] = [];
  let end = -Infinity;
  for (const item of [...items].sort(byStart)) {
    if (item.top >= end) {
      group = [];
      groups.push(group);
    }
    group.push(item);
    end = Math.max(end, item.bottom);
  }
  return groups;
}

function layoutColumnsCluster(
  cluster: CalendarOverlapItem[],
  boxes: Map<string, CalendarOverlapBox>,
): void {
  const lanes: CalendarOverlapItem[][] = [];
  const laneOf = new Map<string, number>();
  for (const item of cluster) {
    const free = lanes.find((placed) =>
      placed.every((other) => !overlaps(other, item)),
    );
    if (free) free.push(item);
    else lanes.push([item]);
    laneOf.set(item.key, free ? lanes.indexOf(free) : lanes.length - 1);
  }
  const count = lanes.length;
  for (const item of cluster) {
    const lane = laneOf.get(item.key) ?? 0;
    let span = 1;
    while (
      lane + span < count &&
      lanes[lane + span]?.every((other) => !overlaps(other, item))
    ) {
      span += 1;
    }
    boxes.set(item.key, {
      left: lane / count,
      width: span / count,
      z: lane + 1,
    });
  }
}

function layoutStackCluster(
  cluster: CalendarOverlapItem[],
  boxes: Map<string, CalendarOverlapBox>,
): void {
  const levels = new Map<string, number>();
  cluster.forEach((item, index) => {
    const under = cluster
      .slice(0, index)
      .filter((other) => overlaps(other, item));
    const level = under.length
      ? Math.max(...under.map((other) => levels.get(other.key) ?? 0)) + 1
      : 0;
    levels.set(item.key, level);
  });
  const depth = Math.max(...levels.values()) + 1;
  const step = Math.min(STACK_STEP, STACK_MAX_INDENT / Math.max(1, depth - 1));
  for (const item of cluster) {
    const level = levels.get(item.key) ?? 0;
    const left = level * step;
    boxes.set(item.key, { left, width: 1 - left, z: level + 1, level, depth });
  }
}

const OVERLAP_LAYOUTS: Record<
  CalendarOverlap,
  (
    cluster: CalendarOverlapItem[],
    boxes: Map<string, CalendarOverlapBox>,
  ) => void
> = { columns: layoutColumnsCluster, stack: layoutStackCluster };

/**
 * Lays out the pieces of one column: `columns` puts overlapping events side
 * by side (each widening into free lanes), `stack` offsets each one over the
 * earlier ones it overlaps.
 */
export function layoutOverlaps(
  items: CalendarOverlapItem[],
  mode: CalendarOverlap,
): Map<string, CalendarOverlapBox> {
  const boxes = new Map<string, CalendarOverlapBox>();
  for (const cluster of clusters(items)) OVERLAP_LAYOUTS[mode](cluster, boxes);
  return boxes;
}

/** A bar of the all-day row over consecutive days. */
export interface CalendarAllDayBar {
  occurrence: CalendarOccurrence;
  lane: number;
  first: number;
  last: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

interface DayRun {
  first: number;
  last: number;
  firstDay: CalendarDay;
  lastDay: CalendarDay;
}

function dayRun(
  occurrence: CalendarOccurrence,
  days: CalendarDay[],
): DayRun | null {
  const covered = days.flatMap((day, first) =>
    onDay(occurrence, day) ? [{ day, index: first }] : [],
  );
  const first = covered[0];
  const last = covered.at(-1);
  if (!first || !last) return null;
  return {
    first: first.index,
    last: last.index,
    firstDay: first.day,
    lastDay: last.day,
  };
}

/** The bars of the all-day row and how many lanes they take. */
export interface CalendarAllDayLayout {
  bars: CalendarAllDayBar[];
  lanes: number;
}

/** The all-day row: all-day events and timed ones of 24 h or more, in lanes. */
export function layoutAllDayRow(
  occurrences: CalendarOccurrence[],
  days: CalendarDay[],
  hiddenDays: readonly number[] = [],
): CalendarAllDayLayout {
  const pieces = occurrences
    .filter(isAllDayRowItem)
    .flatMap((occurrence) => {
      const run = dayRun(occurrence, days);
      return run
        ? [{ ...run, key: `${occurrence.key}#${run.first}`, occurrence }]
        : [];
    })
    .sort(
      (a, b) =>
        a.first - b.first ||
        b.last - b.first - (a.last - a.first) ||
        a.occurrence.start - b.occurrence.start,
    );
  const lanes = packLanes(pieces);
  const bars = pieces.map((piece) => ({
    occurrence: piece.occurrence,
    lane: lanes.get(piece.key) ?? 0,
    first: piece.first,
    last: piece.last,
    continuesBefore:
      piece.occurrence.startDay <=
      shiftShownDay(piece.firstDay.key, -1, hiddenDays),
    continuesAfter:
      piece.occurrence.endDay >=
      shiftShownDay(piece.lastDay.key, 1, hiddenDays),
  }));
  return {
    bars,
    lanes: bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0),
  };
}

/** A bar of the all-day row over the columns of a `resources` view: the resource whose columns it is over. */
export interface CalendarAllDayColumnBar extends CalendarAllDayBar {
  resourceId?: string;
}

/** The bars of the all-day row over time grid columns, and how many lanes they take. */
export interface CalendarAllDayColumnLayout {
  bars: CalendarAllDayColumnBar[];
  lanes: number;
}

/** A run of consecutive columns of one resource. */
interface ColumnRun {
  resourceId?: string;
  start: number;
  columns: CalendarGridColumnModel[];
}

function columnRuns(columns: readonly CalendarGridColumnModel[]): ColumnRun[] {
  const runs: ColumnRun[] = [];
  columns.forEach((column, index) => {
    const last = runs.at(-1);
    if (last && last.resourceId === column.resourceId)
      last.columns.push(column);
    else
      runs.push({
        resourceId: column.resourceId,
        start: index,
        columns: [column],
      });
  });
  return runs;
}

/**
 * The all-day row over time grid columns: each run of columns of one
 * resource lays out the bars of the events planned on it, side by side with
 * the other runs and sharing their lanes.
 */
export function layoutAllDayColumns(
  columns: readonly CalendarGridColumnModel[],
  occurrencesOf: (resourceId: string | undefined) => CalendarOccurrence[],
  hiddenDays: readonly number[] = [],
): CalendarAllDayColumnLayout {
  const bars: CalendarAllDayColumnBar[] = [];
  let lanes = 0;
  for (const run of columnRuns(columns)) {
    const layout = layoutAllDayRow(
      occurrencesOf(run.resourceId),
      run.columns.map((column) => column.day),
      hiddenDays,
    );
    lanes = Math.max(lanes, layout.lanes);
    for (const bar of layout.bars)
      bars.push({
        ...bar,
        first: bar.first + run.start,
        last: bar.last + run.start,
        ...(run.resourceId !== undefined && { resourceId: run.resourceId }),
      });
  }
  return { bars, lanes };
}

/** The runs of consecutive columns of one resource: where each starts, for a row of previews. */
export function resourceRuns(
  columns: readonly CalendarGridColumnModel[],
): Array<{ resourceId?: string; start: number; days: CalendarDayKey[] }> {
  return columnRuns(columns).map((run) => ({
    resourceId: run.resourceId,
    start: run.start,
    days: run.columns.map((column) => column.day.key),
  }));
}
