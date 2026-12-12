import { computed } from "vue";
import type { ComputedRef } from "vue";
import type { AgendaOverlap } from "../../../types/full-agenda.generated";
import type {
  AgendaContext,
  AgendaDay,
  AgendaDayKey,
  AgendaOccurrence,
  ResolvedAgendaOptions,
  ResolvedAgendaView,
} from "./agendaModel";
import type { AgendaDropTarget } from "./agendaDragModel";
import {
  isAllDayRowItem,
  layoutOverlaps,
  timedSegment,
  type AgendaPlacedSpan,
  type AgendaTimedSegment,
} from "./agendaTimeGridLayout";
import {
  GRID_GUTTER_WIDTH,
  gridColumnAt,
  gridColumns,
  gridMinWidth,
  gridTemplate,
  hourMarks,
  resourceHeaderCells,
  type AgendaGridColumnModel,
} from "./agendaTimeGridParts";
import { parseSlots } from "./agendaSlots";
import {
  DAY_MS,
  MINUTES_PER_DAY,
  addDays,
  parseTimeOfDay,
  zonedEpoch,
} from "./agendaTime";

const MINUTES_PER_HOUR = 60;
const MIN_BLOCK_PX = 18;
const COLUMN_MIN_WIDTH = 72;

/** The vertical scale of the grid. */
export interface AgendaGridMetrics {
  dayStart: number;
  dayEnd: number;
  hourHeight: number;
  slotMinutes: number;
  /** Minutes a block is at least drawn over. */
  minMinutes: number;
  bodyHeight: number;
}

/** An event placed in a day's column, in pixels and shares of its width. */
export interface AgendaGridItem {
  key: string;
  occurrence: AgendaOccurrence;
  top: number;
  height: number;
  left: number;
  width: number;
  z: number;
  clippedStart: boolean;
  clippedEnd: boolean;
  /** `stack`: its level and the levels of its stack. */
  level?: number;
  depth?: number;
}

/** What one column draws: the events of its day, and of its resource in a `resources` view. */
export interface AgendaGridColumnLayout {
  key: string;
  day: AgendaDay;
  resourceId?: string;
  items: AgendaGridItem[];
}

/** A labelled line of the grid (an hour of the gutter). */
export interface AgendaGridMark {
  key: string;
  top: number;
  label: string;
}

/** The line drawn across the columns at the start of a named slot of the day. */
export interface AgendaGridSlotLine {
  key: string;
  top: number;
}

function byDay<T extends AgendaPlacedSpan>(spans: T[]): Map<AgendaDayKey, T[]> {
  const index = new Map<AgendaDayKey, T[]>();
  for (const span of spans) {
    for (let day = span.startDay; day <= span.endDay; day = addDays(day, 1)) {
      const list = index.get(day);
      if (list) list.push(span);
      else index.set(day, [span]);
    }
  }
  return index;
}

function gridMetrics(
  options: ResolvedAgendaOptions,
  view: ResolvedAgendaView,
): AgendaGridMetrics {
  const dayStart = parseTimeOfDay(view.dayStart, options.dayStartMinutes);
  const end = parseTimeOfDay(view.dayEnd, options.dayEndMinutes);
  const dayEnd = end > dayStart ? end : MINUTES_PER_DAY;
  const { hourHeight } = options;
  return {
    dayStart,
    dayEnd,
    hourHeight,
    slotMinutes: view.slotMinutes || options.slotMinutes,
    minMinutes: (MIN_BLOCK_PX / hourHeight) * MINUTES_PER_HOUR,
    bodyHeight: ((dayEnd - dayStart) / MINUTES_PER_HOUR) * hourHeight,
  };
}

const pixelsOf = (minutes: number, metrics: AgendaGridMetrics) =>
  ((minutes - metrics.dayStart) / MINUTES_PER_HOUR) * metrics.hourHeight;

interface SegmentBox {
  top: number;
  height: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

function segmentBox(
  segment: AgendaTimedSegment<AgendaPlacedSpan>,
  metrics: AgendaGridMetrics,
): SegmentBox {
  const top = pixelsOf(segment.top, metrics);
  return {
    top,
    height: pixelsOf(segment.bottom, metrics) - top,
    clippedStart: segment.clippedStart,
    clippedEnd: segment.clippedEnd,
  };
}

function columnItems(
  day: AgendaDay,
  occurrences: AgendaOccurrence[],
  metrics: AgendaGridMetrics,
  overlap: AgendaOverlap,
): AgendaGridItem[] {
  const { dayStart, dayEnd, minMinutes } = metrics;
  const segments = occurrences
    .map((occurrence) =>
      timedSegment(occurrence, day, dayStart, dayEnd, minMinutes),
    )
    .filter((segment) => segment !== null);
  const boxes = layoutOverlaps(
    segments.map((segment) => ({
      key: segment.occurrence.key,
      top: segment.top,
      bottom: segment.bottom,
    })),
    overlap,
  );
  return segments.map((segment) => ({
    key: segment.occurrence.key,
    occurrence: segment.occurrence,
    ...segmentBox(segment, metrics),
    ...(boxes.get(segment.occurrence.key) ?? { left: 0, width: 1, z: 1 }),
  }));
}

function gridLinesStyle(metrics: AgendaGridMetrics) {
  const { dayStart, slotMinutes, hourHeight } = metrics;
  const slotPx = (slotMinutes / MINUTES_PER_HOUR) * hourHeight;
  const firstSlot = Math.ceil(dayStart / slotMinutes) * slotMinutes;
  const firstHour = Math.ceil(dayStart / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;
  return {
    backgroundImage:
      "linear-gradient(to bottom, var(--ui-border) 1px, transparent 1px), linear-gradient(to bottom, var(--ui-border-muted) 1px, transparent 1px)",
    backgroundSize: `100% ${hourHeight}px, 100% ${slotPx}px`,
    backgroundPosition: `0 ${pixelsOf(firstHour, metrics)}px, 0 ${pixelsOf(firstSlot, metrics)}px`,
  };
}

/** A grid body to resolve a point over. */
export interface AgendaGridBody {
  body: HTMLElement;
  /** Its scrolling area: the sticky gutter hides the first columns. */
  scroller: HTMLElement | null;
  columns: AgendaGridColumnModel[];
  metrics: AgendaGridMetrics;
}

/** The time under a point of a grid's body: raw minutes (the drag engine snaps). */
export function resolveGridBody(
  grid: AgendaGridBody,
  x: number,
  y: number,
): AgendaDropTarget | null {
  const rect = grid.body.getBoundingClientRect();
  const scrollerLeft = grid.scroller?.getBoundingClientRect().left;
  if (scrollerLeft !== undefined && x < scrollerLeft + GRID_GUTTER_WIDTH) {
    return null;
  }
  const index = gridColumnAt(grid.columns.length, x - rect.left, rect.width);
  const column = grid.columns[index];
  if (!column) return null;
  const { dayStart, dayEnd, hourHeight } = grid.metrics;
  const minutes = dayStart + ((y - rect.top) / hourHeight) * MINUTES_PER_HOUR;
  return {
    day: column.day.key,
    minutes: Math.min(Math.max(minutes, dayStart), dayEnd - 1),
    ...(column.resourceId !== undefined && { resourceId: column.resourceId }),
  };
}

function useGridHours(
  ctx: AgendaContext,
  metrics: ComputedRef<AgendaGridMetrics>,
) {
  const labelDay = computed(() => {
    const days = ctx.range.value.days;
    const plain = days.find((day) => day.end - day.start === DAY_MS);
    return plain?.key ?? addDays(days[0]?.key ?? ctx.today.value, 1);
  });
  return computed<AgendaGridMark[]>(() =>
    hourMarks(metrics.value.dayStart, metrics.value.dayEnd).map((minutes) => ({
      key: `${minutes}`,
      top: pixelsOf(minutes, metrics.value),
      label: ctx.format.time(
        zonedEpoch(labelDay.value, minutes, ctx.options.value.timeZone),
      ),
    })),
  );
}

const timedByDay = (occurrences: readonly AgendaOccurrence[]) =>
  byDay([...occurrences].filter((item) => !isAllDayRowItem(item)));

function useSlotLines(
  ctx: AgendaContext,
  metrics: ComputedRef<AgendaGridMetrics>,
) {
  return computed<AgendaGridSlotLine[]>(() =>
    parseSlots(ctx.options.value.raw.slots ?? [])
      .filter(
        (slot) =>
          slot.startMinutes >= metrics.value.dayStart &&
          slot.startMinutes < metrics.value.dayEnd,
      )
      .map((slot) => ({
        key: slot.id,
        top: pixelsOf(slot.startMinutes, metrics.value),
      })),
  );
}

/** The state of a time grid view, from the agenda's context. */
export function useAgendaTimeGrid(ctx: AgendaContext) {
  const options = computed(() => ctx.options.value);
  const metrics = computed(() => gridMetrics(options.value, ctx.view.value));
  const days = computed(() => ctx.range.value.days);
  const isByResource = computed(() => ctx.view.value.type === "resources");
  const columns = computed(() =>
    gridColumns(
      days.value,
      isByResource.value ? ctx.shownResources.value : null,
    ),
  );
  const timed = computed(() => timedByDay(ctx.occurrences.value));
  const timedOfResource = computed(
    () =>
      new Map(
        [...ctx.resourceOccurrences.value].map(([id, list]) => [
          id,
          timedByDay(list),
        ]),
      ),
  );
  const timedIn = (column: AgendaGridColumnModel): AgendaOccurrence[] => {
    const index =
      column.resourceId === undefined
        ? timed.value
        : timedOfResource.value.get(column.resourceId);
    return index?.get(column.day.key) ?? [];
  };

  const columnLayouts = computed<AgendaGridColumnLayout[]>(() =>
    columns.value.map((column) => ({
      key: column.key,
      day: column.day,
      resourceId: column.resourceId,
      items: columnItems(
        column.day,
        timedIn(column),
        metrics.value,
        options.value.raw.overlap ?? "columns",
      ),
    })),
  );

  return {
    metrics,
    days,
    columns,
    resourceCells: computed(() =>
      isByResource.value
        ? resourceHeaderCells(ctx.shownResources.value, days.value.length)
        : [],
    ),
    template: computed(() =>
      gridTemplate(columns.value.length, COLUMN_MIN_WIDTH),
    ),
    minWidth: computed(() =>
      gridMinWidth(columns.value.length, COLUMN_MIN_WIDTH),
    ),
    columnLayouts,
    hours: useGridHours(ctx, metrics),
    slotLines: useSlotLines(ctx, metrics),
    linesStyle: computed(() => gridLinesStyle(metrics.value)),
    resolveBody: (
      body: HTMLElement,
      scroller: HTMLElement | null,
      x: number,
      y: number,
    ) =>
      resolveGridBody(
        { body, scroller, columns: columns.value, metrics: metrics.value },
        x,
        y,
      ),
  };
}
