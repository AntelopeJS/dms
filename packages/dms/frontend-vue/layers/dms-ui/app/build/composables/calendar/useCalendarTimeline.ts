import { computed, type ComputedRef, type Ref } from "vue";
import type { CalendarTimelineScale } from "../../../types/calendar.generated";
import type { CalendarContext } from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import { groupResources } from "./calendarResources";
import { parseSlots } from "./calendarSlots";
import { MINUTES_PER_DAY, parseTimeOfDay, zonedMinutes } from "./calendarTime";
import { snapInstant } from "./calendarDragBasics";
import { CALENDAR_SLOT_MINUTES } from "./calendarOptions";
import {
  buildTimelineAxis,
  dayBreaks,
  dayCells,
  shownPositionOf,
  type TimelineColumn,
  type TimelineDayCell,
} from "./calendarTimelineAxis";
import {
  buildTimelineRows,
  rowAt,
  type PlaceSpanOptions,
  type TimelineMetrics,
  type TimelineRow,
} from "./calendarTimelineLayout";
import { timelineTargetAt } from "./calendarTimelineTarget";

/** Pixels of the resource column. */
export const TIMELINE_RESOURCE_WIDTH = 200;
/** Pixels of the resource column of a compact calendar. */
export const TIMELINE_COMPACT_RESOURCE_WIDTH = 120;
/**
 * Pixels under which a column of each scale does not shrink: the track
 * scrolls sideways instead. A day column holds a shift's hours
 * ("09:30–18:30") in one chip.
 */
const TIMELINE_COLUMN_MIN_WIDTHS: Record<CalendarTimelineScale, number> = {
  hour: 72,
  slot: 72,
  day: 112,
};

const METRICS: TimelineMetrics = {
  laneHeight: 28,
  rowPadding: 4,
  minRowHeight: 44,
  groupHeight: 32,
};

/** The elements a point is measured against. */
export interface TimelineElements {
  /** The scrolling viewport. */
  scroller: Ref<HTMLElement | null>;
  /** The rows' area under the header: the resource column, then the track. */
  body: Ref<HTMLElement | null>;
}

/** The state of the timeline view, from the calendar's context. */
export interface CalendarTimelineState {
  scale: ComputedRef<CalendarTimelineScale>;
  columns: ComputedRef<TimelineColumn[]>;
  dayCells: ComputedRef<TimelineDayCell[]>;
  /** The columns where a new day starts, the first one left out. */
  breaks: ComputedRef<number[]>;
  rows: ComputedRef<TimelineRow[]>;
  bodyHeight: ComputedRef<number>;
  metrics: TimelineMetrics;
  resourceWidth: ComputedRef<number>;
  /** The width under which the track scrolls sideways, in pixels. */
  trackMinWidth: ComputedRef<number>;
  /** How spans are placed along the columns. */
  placement: ComputedRef<PlaceSpanOptions>;
  /** Where the current time falls along the columns, `null` outside the time they show. */
  nowPosition: ComputedRef<number | null>;
  /** What a point is over; `snap` floors a time to the view's step (a click), else it is raw (a drag). */
  targetAt: (
    clientX: number,
    clientY: number,
    snap: boolean,
  ) => CalendarDropTarget | null;
}

function useTimelineAxis(ctx: CalendarContext) {
  const options = computed(() => ctx.options.value);
  const slots = computed(() =>
    parseSlots(options.value.raw.resources?.slots ?? []),
  );
  const scale = computed<CalendarTimelineScale>(
    () => ctx.view.value.scale ?? "hour",
  );
  const columns = computed(() => {
    const dayStartMinutes = parseTimeOfDay(ctx.view.value.dayStart, 0);
    const end = parseTimeOfDay(ctx.view.value.dayEnd, MINUTES_PER_DAY);
    return buildTimelineAxis({
      days: ctx.range.value.days,
      scale: scale.value,
      slots: slots.value,
      dayStartMinutes,
      dayEndMinutes: end > dayStartMinutes ? end : MINUTES_PER_DAY,
      timeZone: options.value.timeZone,
      labels: {
        hour: (epoch) => ctx.format.time(epoch),
        slot: (slot) => ctx.text(slot.label),
        day: (day) => ctx.format.day(day.key, "short"),
      },
    });
  });
  return { scale, columns };
}

/** The layout of the timeline view: its columns, its rows and what a point is over. */
export function useCalendarTimeline(
  ctx: CalendarContext,
  elements: TimelineElements,
): CalendarTimelineState {
  const { scale, columns } = useTimelineAxis(ctx);
  const placement = computed<PlaceSpanOptions>(() => ({
    wholeColumns: scale.value === "day",
    rangeStart: ctx.range.value.start,
    rangeEnd: ctx.range.value.end,
  }));
  const rows = computed(() =>
    buildTimelineRows({
      sections: groupResources(
        ctx.shownResources.value,
        ctx.resourceGroups.value,
      ),
      folded: ctx.foldedGroups.value,
      occurrences: ctx.resourceOccurrences.value,
      columns: columns.value,
      metrics: METRICS,
      ...placement.value,
    }),
  );
  const resourceWidth = computed(() =>
    ctx.compact.value
      ? TIMELINE_COMPACT_RESOURCE_WIDTH
      : TIMELINE_RESOURCE_WIDTH,
  );

  function targetAt(
    clientX: number,
    clientY: number,
    snap: boolean,
  ): CalendarDropTarget | null {
    const scroller = elements.scroller.value;
    const body = elements.body.value;
    if (!scroller || !body) return null;
    if (clientX < scroller.getBoundingClientRect().left + resourceWidth.value)
      return null;
    const rect = body.getBoundingClientRect();
    const trackWidth = rect.width - resourceWidth.value;
    const row = rowAt(rows.value, clientY - rect.top);
    if (trackWidth <= 0 || row?.kind !== "resource") return null;
    const target = timelineTargetAt({
      columns: columns.value,
      position:
        ((clientX - rect.left - resourceWidth.value) / trackWidth) *
        columns.value.length,
      scale: scale.value,
      resourceId: row.resource.id,
      timeZone: ctx.options.value.timeZone,
    });
    if (!snap || scale.value !== "hour" || target?.instant === undefined)
      return target;
    const instant = snapInstant(
      target.instant,
      CALENDAR_SLOT_MINUTES,
      ctx.options.value.timeZone,
      "floor",
    );
    return {
      ...target,
      instant,
      minutes: zonedMinutes(instant, ctx.options.value.timeZone),
    };
  }

  return {
    scale,
    columns,
    dayCells: computed(() => dayCells(columns.value)),
    breaks: computed(() => dayBreaks(columns.value)),
    rows,
    bodyHeight: computed(() => {
      const last = rows.value.at(-1);
      return last ? last.top + last.height : 0;
    }),
    metrics: METRICS,
    resourceWidth,
    trackMinWidth: computed(
      () => columns.value.length * TIMELINE_COLUMN_MIN_WIDTHS[scale.value],
    ),
    placement,
    nowPosition: computed(() =>
      scale.value === "day"
        ? null
        : shownPositionOf(columns.value, ctx.now.value),
    ),
    targetAt,
  };
}
