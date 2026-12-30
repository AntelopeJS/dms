import { computed } from "vue";
import type { ComputedRef } from "vue";
import type {
  CalendarContext,
  CalendarDay,
  CalendarOccurrence,
  ResolvedCalendarOptions,
} from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import { layoutOverlaps, timedSegment } from "./calendarTimeGridLayout";
import { CALENDAR_HOUR_HEIGHT, CALENDAR_SLOT_MINUTES } from "./calendarOptions";
import {
  GRID_GUTTER_WIDTH,
  gridColumnAt,
  gridColumns,
  gridMinWidth,
  gridTemplate,
  hourMarks,
  resourceHeaderCells,
  type CalendarGridColumnModel,
} from "./calendarTimeGridParts";
import { parseSlots } from "./calendarSlots";
import { DAY_MS, MINUTES_PER_DAY, addDays, zonedEpoch } from "./calendarTime";

const MINUTES_PER_HOUR = 60;
const MIN_BLOCK_PX = 18;
const COLUMN_MIN_WIDTH = 72;

/** The vertical scale of the grid. */
export interface CalendarGridMetrics {
  dayStart: number;
  dayEnd: number;
  hourHeight: number;
  /** Minutes a block is at least drawn over. */
  minMinutes: number;
  bodyHeight: number;
}

/** An event placed in a day's column, in pixels and shares of its width. */
export interface CalendarGridItem {
  key: string;
  occurrence: CalendarOccurrence;
  top: number;
  height: number;
  left: number;
  width: number;
  z: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

/** What one column draws: the events of its day, and of its resource in a `resources` view. */
export interface CalendarGridColumnLayout {
  key: string;
  day: CalendarDay;
  resourceId?: string;
  items: CalendarGridItem[];
}

/** A labelled line of the grid (an hour of the gutter). */
export interface CalendarGridMark {
  key: string;
  top: number;
  label: string;
}

/** The line drawn across the columns at the start of a named slot of the day. */
export interface CalendarGridSlotLine {
  key: string;
  top: number;
}

function gridMetrics(options: ResolvedCalendarOptions): CalendarGridMetrics {
  const dayStart = options.dayStartMinutes;
  const dayEnd =
    options.dayEndMinutes > dayStart ? options.dayEndMinutes : MINUTES_PER_DAY;
  const hourHeight = CALENDAR_HOUR_HEIGHT;
  return {
    dayStart,
    dayEnd,
    hourHeight,
    minMinutes: (MIN_BLOCK_PX / hourHeight) * MINUTES_PER_HOUR,
    bodyHeight: ((dayEnd - dayStart) / MINUTES_PER_HOUR) * hourHeight,
  };
}

/** Pixel offset of `minutes` from the top of a time-grid column. */
export const pixelsOf = (minutes: number, metrics: CalendarGridMetrics) =>
  ((minutes - metrics.dayStart) / MINUTES_PER_HOUR) * metrics.hourHeight;

function columnItems(
  day: CalendarDay,
  occurrences: CalendarOccurrence[],
  metrics: CalendarGridMetrics,
): CalendarGridItem[] {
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
  );
  return segments.map((segment) => {
    const top = pixelsOf(segment.top, metrics);
    return {
      key: segment.occurrence.key,
      occurrence: segment.occurrence,
      top,
      height: pixelsOf(segment.bottom, metrics) - top,
      clippedStart: segment.clippedStart,
      clippedEnd: segment.clippedEnd,
      ...(boxes.get(segment.occurrence.key) ?? { left: 0, width: 1, z: 1 }),
    };
  });
}

function gridLinesStyle(metrics: CalendarGridMetrics) {
  const { dayStart, hourHeight } = metrics;
  const slotMinutes = CALENDAR_SLOT_MINUTES;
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
export interface CalendarGridBody {
  body: HTMLElement;
  /** Its scrolling area: the sticky gutter hides the first columns. */
  scroller: HTMLElement | null;
  columns: CalendarGridColumnModel[];
  metrics: CalendarGridMetrics;
}

/** The time under a point of a grid's body: raw minutes (the drag engine snaps). */
export function resolveGridBody(
  grid: CalendarGridBody,
  x: number,
  y: number,
): CalendarDropTarget | null {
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
  ctx: CalendarContext,
  metrics: ComputedRef<CalendarGridMetrics>,
) {
  const labelDay = computed(() => {
    const days = ctx.range.value.days;
    const plain = days.find((day) => day.end - day.start === DAY_MS);
    return plain?.key ?? addDays(days[0]?.key ?? ctx.today.value, 1);
  });
  return computed<CalendarGridMark[]>(() =>
    hourMarks(metrics.value.dayStart, metrics.value.dayEnd).map((minutes) => ({
      key: `${minutes}`,
      top: pixelsOf(minutes, metrics.value),
      label: ctx.format.time(
        zonedEpoch(labelDay.value, minutes, ctx.options.value.timeZone),
      ),
    })),
  );
}

function useSlotLines(
  ctx: CalendarContext,
  metrics: ComputedRef<CalendarGridMetrics>,
) {
  return computed<CalendarGridSlotLine[]>(() =>
    parseSlots(ctx.options.value.raw.resources?.slots ?? [])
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

/** The state of a time grid view, from the calendar's context. */
export function useCalendarTimeGrid(ctx: CalendarContext) {
  const metrics = computed(() => gridMetrics(ctx.options.value));
  const days = computed(() => ctx.range.value.days);
  const isByResource = computed(() => ctx.view.value.type === "resources");
  const columns = computed(() =>
    gridColumns(
      days.value,
      isByResource.value ? ctx.shownResources.value : null,
    ),
  );

  const columnLayouts = computed<CalendarGridColumnLayout[]>(() =>
    columns.value.map((column) => ({
      key: column.key,
      day: column.day,
      resourceId: column.resourceId,
      items: columnItems(
        column.day,
        column.resourceId === undefined
          ? ctx.occurrences.value
          : (ctx.resourceOccurrences.value.get(column.resourceId) ?? []),
        metrics.value,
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
