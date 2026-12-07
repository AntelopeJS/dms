import type {
  AgendaResource,
  AgendaResourceGroup,
} from "../../../types/full-agenda.generated";
import type { AgendaOccurrence } from "./agendaModel";
import type { AgendaResourceSection } from "./agendaResources";
import { positionOf, type TimelineColumn } from "./agendaTimelineAxis";

/** Positions closer than this are equal (float noise of fractions). */
const EPSILON = 1e-6;
/** The narrowest stretch drawn, in columns: a zero-length event, or one inside a break. */
export const MIN_SPAN = 0.25;

/** A stretch of the columns, in fractional column indices. */
export interface TimelineSpan {
  from: number;
  to: number;
  /** It runs on from before this stretch: an earlier range, or time the columns leave out. */
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/** How a span is laid along the columns. */
export interface PlaceSpanOptions {
  /** A timeline by day: a timed event takes the whole days it touches. */
  wholeColumns: boolean;
  /** The bounds of the range shown, epoch ms. */
  rangeStart: number;
  rangeEnd: number;
}

function startsInColumn(
  columns: readonly TimelineColumn[],
  start: number,
): boolean {
  const column = columns[Math.floor(positionOf(columns, start) + EPSILON)];
  return (
    Boolean(column) &&
    start >= (column?.start ?? Infinity) &&
    start < (column?.end ?? 0)
  );
}

function endsInColumn(
  columns: readonly TimelineColumn[],
  end: number,
): boolean {
  const column = columns[Math.ceil(positionOf(columns, end) - EPSILON) - 1];
  return (
    Boolean(column) &&
    end > (column?.start ?? Infinity) &&
    end <= (column?.end ?? 0)
  );
}

/**
 * The stretch of the columns an event covers: from where it starts to where
 * it ends, the time the columns leave out collapsed, so an event that outlasts
 * the last slot of a day runs on into the first slots of the next. A stretch
 * too thin to see is widened to {@link MIN_SPAN}.
 */
export function placeSpan(
  columns: readonly TimelineColumn[],
  start: number,
  end: number,
  options: PlaceSpanOptions,
): TimelineSpan | null {
  if (!columns.length) return null;
  const last = Math.max(end, start);
  let from = positionOf(columns, start);
  let to = positionOf(columns, last);
  if (options.wholeColumns) {
    from = Math.floor(from + EPSILON);
    to = Math.max(from + 1, Math.ceil(to - EPSILON));
  }
  if (to - from < MIN_SPAN) {
    from = Math.min(from, columns.length - MIN_SPAN);
    to = from + MIN_SPAN;
  }
  return {
    from,
    to,
    continuesBefore:
      start < options.rangeStart ||
      (!options.wholeColumns && !startsInColumn(columns, start)),
    continuesAfter:
      end > options.rangeEnd ||
      (!options.wholeColumns && !endsInColumn(columns, last)),
  };
}

/** An occurrence placed on the row of a resource. */
export interface TimelinePlaced extends TimelineSpan {
  key: string;
  occurrence: AgendaOccurrence;
  lane: number;
}

/**
 * Gives each placed occurrence the first lane free at its start, the earlier
 * and the longer first: overlapping events stack, the row growing one lane
 * per level. Returns the number of lanes used.
 */
export function assignLanes(items: TimelinePlaced[]): number {
  items.sort((a, b) => a.from - b.from || b.to - a.to);
  const laneEnds: number[] = [];
  for (const item of items) {
    let lane = laneEnds.findIndex((end) => end <= item.from + EPSILON);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = item.to;
    item.lane = lane;
  }
  return laneEnds.length;
}

/** The heights of the rows, in pixels. */
export interface TimelineMetrics {
  laneHeight: number;
  rowPadding: number;
  minRowHeight: number;
  groupHeight: number;
}

interface TimelineRowBase {
  key: string;
  top: number;
  height: number;
}

/** The row of a resource: its events in lanes. */
export interface TimelineResourceRow extends TimelineRowBase {
  kind: "resource";
  resource: AgendaResource;
  items: TimelinePlaced[];
}

/** The folding header of a group, with the number of resources it holds. */
export interface TimelineGroupRow extends TimelineRowBase {
  kind: "group";
  group: AgendaResourceGroup;
  count: number;
  folded: boolean;
}

export type TimelineRow = TimelineResourceRow | TimelineGroupRow;

/** What the rows are built from. */
export interface TimelineRowsInput extends PlaceSpanOptions {
  /** The shown resources by group: the ones of no group first, then each group. */
  sections: readonly AgendaResourceSection[];
  folded: ReadonlySet<string>;
  /** The occurrences planned on each shown resource, by resource id. */
  occurrences: ReadonlyMap<string, readonly AgendaOccurrence[]>;
  columns: readonly TimelineColumn[];
  metrics: TimelineMetrics;
}

function placeAll(
  occurrences: readonly AgendaOccurrence[],
  input: TimelineRowsInput,
): TimelinePlaced[] {
  const placed: TimelinePlaced[] = [];
  for (const occurrence of occurrences) {
    const span = placeSpan(
      input.columns,
      occurrence.start,
      occurrence.end,
      input,
    );
    if (span)
      placed.push({ key: occurrence.key, occurrence, lane: 0, ...span });
  }
  return placed;
}

function resourceRow(
  resource: AgendaResource,
  top: number,
  input: TimelineRowsInput,
): TimelineResourceRow {
  const items = placeAll(input.occurrences.get(resource.id) ?? [], input);
  const lanes = assignLanes(items);
  const { metrics } = input;
  return {
    kind: "resource",
    key: `r:${resource.id}`,
    top,
    height: Math.max(
      metrics.minRowHeight,
      lanes * metrics.laneHeight + 2 * metrics.rowPadding,
    ),
    resource,
    items,
  };
}

/**
 * The rows of a timeline: a row per shown resource; a resource of a group
 * under the group's folding header, which keeps its count when folded and
 * hides its rows.
 */
export function buildTimelineRows(input: TimelineRowsInput): TimelineRow[] {
  const rows: TimelineRow[] = [];
  let top = 0;
  const push = (row: TimelineRow) => {
    rows.push(row);
    top += row.height;
  };
  for (const section of input.sections) {
    const { group } = section;
    const folded = group !== null && input.folded.has(group.id);
    if (group)
      push({
        kind: "group",
        key: `g:${group.id}`,
        top,
        height: input.metrics.groupHeight,
        group,
        count: section.resources.length,
        folded,
      });
    if (folded) continue;
    for (const resource of section.resources)
      push(resourceRow(resource, top, input));
  }
  return rows;
}

/** The row at a height of the rows' area, `null` past the last one. */
export function rowAt(
  rows: readonly TimelineRow[],
  y: number,
): TimelineRow | null {
  return rows.find((row) => y >= row.top && y < row.top + row.height) ?? null;
}
