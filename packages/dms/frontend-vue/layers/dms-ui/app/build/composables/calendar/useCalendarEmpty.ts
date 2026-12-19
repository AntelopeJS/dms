import { computed, type ComputedRef } from "vue";
import type { CalendarCreateTrigger } from "../../../types/calendar.generated";
import type { CalendarContext, ResolvedCalendarView } from "./calendarModel";
import { useCalendarCreateLabel } from "./useCalendarCreateLabel";

/** What an empty period says, and how to add an event to it. */
export interface CalendarEmptyText {
  message: string;
  /** Present when the caller can create an event. */
  hint?: string;
}

const DAYS_PER_WEEK = 7;

const TRIGGER_HINTS: Record<CalendarCreateTrigger, string> = {
  click: "dms.calendar.empty.hint_click",
  doubleClick: "dms.calendar.empty.hint_double_click",
  drag: "dms.calendar.empty.hint_drag",
};

/** What a view covers, as the wording of its empty period names it. */
function coverOf(
  view: Pick<ResolvedCalendarView, "type" | "duration">,
): "day" | "week" | "days" | "month" | "list" | "year" {
  if (view.type !== "resources" && view.type !== "timeline") return view.type;
  if (view.duration === 1) return "day";
  return view.duration === DAYS_PER_WEEK ? "week" : "days";
}

/**
 * The key of the message of an empty period: a view says what it covers, and a
 * `resources` or `timeline` view says it as the time grid of as many days
 * would. A single day other than today is "this day".
 */
export function emptyMessageKey(
  view: Pick<ResolvedCalendarView, "type" | "duration">,
  showsToday: boolean,
): string {
  const cover = coverOf(view);
  if (cover === "day" && !showsToday) return "dms.calendar.empty.other_day";
  return `dms.calendar.empty.${cover}`;
}

/**
 * The words of an empty period, per view. The hint tells how to add an event
 * where the caller can create: the slot's gesture the create trigger names,
 * and in the list, which has no slots, the toolbar's button when it shows.
 */
export function useCalendarEmpty(
  ctx: CalendarContext,
  hasCreateButton: () => boolean,
): ComputedRef<CalendarEmptyText> {
  const { t } = useI18n();
  const createLabel = useCalendarCreateLabel(ctx);
  return computed(() => {
    const { type } = ctx.view.value;
    const showsToday = ctx.range.value.days.some((day) => day.isToday);
    const message = t(emptyMessageKey(ctx.view.value, showsToday));
    const { canCreate, createTrigger } = ctx.options.value;
    if (!canCreate) return { message };
    if (type !== "list")
      return { message, hint: t(TRIGGER_HINTS[createTrigger]) };
    return hasCreateButton()
      ? {
          message,
          hint: t("dms.calendar.empty.hint_button", {
            label: createLabel.value,
          }),
        }
      : { message };
  });
}
