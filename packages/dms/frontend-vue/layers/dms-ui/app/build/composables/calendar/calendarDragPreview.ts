import type { NamedValue } from "vue-i18n";

import type { Ref } from "vue";
import type {
  CalendarContext,
  CalendarFormat,
  CalendarViewRange,
  ResolvedCalendarOptions,
  ResolvedCalendarView,
} from "./calendarModel";
import type {
  CalendarDragPreview,
  CalendarDropTarget,
} from "./calendarDragModel";
import { placeDrag } from "./calendarDragMath";
import { samePlacement } from "./calendarDragBasics";
import type {
  CalendarDragConfig,
  CalendarDragSource,
} from "./calendarDragBasics";
import {
  CALENDAR_DEFAULT_DURATION_MINUTES,
  CALENDAR_SLOT_MINUTES,
  CALENDAR_SNAP_MINUTES,
} from "./calendarOptions";
import type { CalendarNudgeContext } from "./calendarDragKeys";

/** What the drag engine needs of the calendar (`useCalendar` passes its context's parts). */
export interface CalendarDragDeps {
  options: Readonly<Ref<ResolvedCalendarOptions>>;
  /** The view drawn: its hidden days. */
  view: Readonly<Ref<ResolvedCalendarView>>;
  /** The range shown: when it moves, a moved event no longer takes the focus back, and a drag in progress goes on over the new days. */
  range: Readonly<Ref<CalendarViewRange>>;
  apply: CalendarContext["apply"];
  createAt: CalendarContext["createAt"];
  /** Whether events can be dropped, or created, on the resource (`editable: false` refuses). */
  isResourceEditable: (resourceId: string) => boolean;
  format: CalendarFormat;
  t: (key: string, params?: NamedValue) => string;
}

/**
 * The step a drag snaps its times to in a view: a timeline by hour snaps to
 * `CALENDAR_SLOT_MINUTES`, by slot to the minute (the target is already a slot
 * start or end); every other view to the calendar's snap.
 */
export function viewSnapMinutes(view: ResolvedCalendarView): number {
  if (view.type !== "timeline") return CALENDAR_SNAP_MINUTES;
  if (view.scale === "hour") return CALENDAR_SLOT_MINUTES;
  return view.scale === "slot" ? 1 : CALENDAR_SNAP_MINUTES;
}

/** The configuration a placement reads, from the resolved options. */
export function dragConfig(
  options: ResolvedCalendarOptions,
  hiddenDays: number[],
  snapMinutes = CALENDAR_SNAP_MINUTES,
): CalendarDragConfig {
  return {
    timeZone: options.timeZone,
    hiddenDays,
    snapMinutes,
    defaultDurationMinutes: CALENDAR_DEFAULT_DURATION_MINUTES,
    minDurationMinutes: CALENDAR_SNAP_MINUTES,
  };
}

/** The drag configuration of the view drawn. */
export const viewDragConfig = (deps: CalendarDragDeps): CalendarDragConfig =>
  dragConfig(
    deps.options.value,
    deps.view.value.hiddenDays,
    viewSnapMinutes(deps.view.value),
  );

/** What a key's move reads of the view: a key moves a timeline by hour by its step, every other view by the calendar's snap. */
export function viewNudgeContext(deps: CalendarDragDeps): CalendarNudgeContext {
  const config = viewDragConfig(deps);
  const { view } = deps;
  const isByHour =
    view.value.type === "timeline" && view.value.scale === "hour";
  return {
    snapMinutes: isByHour ? config.snapMinutes : CALENDAR_SNAP_MINUTES,
    hiddenDays: config.hiddenDays,
    timeZone: config.timeZone,
  };
}

/**
 * The resource a drag is drawn in: a move goes where it drops, a resize stays
 * in the resource of the chip it began on, a created range in the resource it
 * began in.
 */
function previewResource(
  source: CalendarDragSource,
  target: CalendarDropTarget,
): string | undefined {
  if (source.kind === "move") return target.resourceId;
  if (source.kind === "create")
    return source.origin?.resourceId ?? target.resourceId;
  return source.resourceId;
}

/** Whether a drag may land over `target`: a move or a created range is refused on a resource that is not editable. */
export function isDropAllowed(
  deps: CalendarDragDeps,
  source: CalendarDragSource,
  target: CalendarDropTarget,
): boolean {
  const resourceId = previewResource(source, target);
  if (resourceId === undefined) return true;
  if (source.kind !== "move" && source.kind !== "create") return true;
  return deps.isResourceEditable(resourceId);
}

/** The preview of a drag over a target: where it lands. */
export function buildPreview(
  deps: CalendarDragDeps,
  source: CalendarDragSource,
  target: CalendarDropTarget,
): CalendarDragPreview {
  const resourceId = previewResource(source, target);
  return {
    kind: source.kind,
    ...(source.kind !== "create" && { occurrenceKey: source.occurrence.key }),
    ...placeDrag(source, target, viewDragConfig(deps)),
    ...(resourceId !== undefined && { resourceId }),
  };
}

/** Both previews draw the same: the views need no update. */
export function samePreview(
  a: CalendarDragPreview | null,
  b: CalendarDragPreview | null,
): boolean {
  if (!a || !b) return a === b;
  return (
    samePlacement(a, b) && a.kind === b.kind && a.resourceId === b.resourceId
  );
}
