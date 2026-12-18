import { computed, ref, type ComputedRef, type Ref } from "vue";
import type { AgendaViewType } from "../../../types/full-agenda.generated";
import type {
  AgendaContext,
  AgendaDayKey,
  AgendaOccurrence,
} from "./agendaModel";
import type { AgendaDropTarget } from "./agendaDragModel";
import { lastDayOf } from "./agendaDragBasics";
import {
  buildYearPlanner,
  isYearFocusKey,
  moveYearFocus,
  type YearPlannerCell,
  type YearPlannerMonth,
} from "./agendaYearLayout";
import { parseDayKey, zonedDayKey } from "./agendaTime";

/** The views a click on a day with several events goes to, the first the agenda offers wins. */
const DAY_VIEW_PREFERENCE: readonly AgendaViewType[] = [
  "day",
  "list",
  "week",
  "month",
];

const DAY_ATTRIBUTE = "data-agenda-day";

/** The day under a point, read from the `data-agenda-day` of the cell there. */
function dayAt(clientX: number, clientY: number): AgendaDropTarget | null {
  if (!("elementFromPoint" in document)) return null;
  const cell = document
    .elementFromPoint(clientX, clientY)
    ?.closest<HTMLElement>(`[${DAY_ATTRIBUTE}]`);
  const day = cell?.getAttribute(DAY_ATTRIBUTE);
  return day ? { day, allDay: true } : null;
}

/** What the year planner draws and does, over the agenda's context. */
export interface AgendaYearState {
  planner: ComputedRef<YearPlannerMonth[]>;
  /** The one day in the tab order. */
  tabbableDay: ComputedRef<AgendaDayKey>;
  /** The days the drag preview covers. */
  previewDays: ComputedRef<ReadonlySet<AgendaDayKey>>;
  /** What a day reads as: the day and the title of every event on it. */
  labelOf: (cell: YearPlannerCell) => string;
  /** A click on a day: opens its event, goes to the day, or creates. */
  click: (cell: YearPlannerCell, isDouble: boolean) => void;
  /** pointerdown on a day: starts the move of its first event, or a range over empty days. */
  press: (pointer: PointerEvent, cell: YearPlannerCell) => void;
  /** An arrow key on a day moves the focus; true when it was one. */
  key: (event: KeyboardEvent, cell: YearPlannerCell) => boolean;
  /** The focus reached a day: it is now the one in the tab order. */
  focused: (day: AgendaDayKey) => void;
  /** Where the pointer is over the planner, for the drag engine. */
  resolve: (clientX: number, clientY: number) => AgendaDropTarget | null;
}

function useYearPreview(ctx: AgendaContext) {
  return computed(() => {
    const preview = ctx.drag.preview.value;
    const days = new Set<AgendaDayKey>();
    if (!preview) return days;
    const { timeZone } = ctx.options.value;
    const first = zonedDayKey(preview.start, timeZone);
    const last = lastDayOf(preview, timeZone);
    for (const { key } of ctx.range.value.days)
      if (key >= first && key <= last) days.add(key);
    return days;
  });
}

function useYearPointer(ctx: AgendaContext) {
  function goToDayOf(cell: YearPlannerCell, first: AgendaOccurrence): void {
    const offered = new Set(ctx.views.value.map((view) => view.type));
    const type = DAY_VIEW_PREFERENCE.find((candidate) =>
      offered.has(candidate),
    );
    if (cell.day && type) ctx.goTo(cell.day, type);
    else ctx.open(first);
  }

  return {
    click(cell: YearPlannerCell, isDouble: boolean): void {
      if (!cell.day) return;
      const [first, second] = cell.occurrences;
      if (!first) {
        ctx.clickEmpty({ day: cell.day, allDay: true }, isDouble);
        return;
      }
      if (isDouble) return;
      if (second) goToDayOf(cell, first);
      else ctx.open(first);
    },
    press(pointer: PointerEvent, cell: YearPlannerCell): void {
      if (!cell.day) return;
      const [first] = cell.occurrences;
      if (first) ctx.drag.startOccurrence(pointer, first, "move");
      else ctx.drag.startEmpty(pointer, { day: cell.day, allDay: true });
    },
  };
}

function useYearFocus(
  ctx: AgendaContext,
  scroller: Ref<HTMLElement | null>,
  year: ComputedRef<number>,
) {
  const focusedDay = ref<AgendaDayKey | null>(null);
  const tabbableDay = computed(() => {
    const { from, to } = ctx.range.value;
    const candidates = [focusedDay.value, ctx.today.value];
    return candidates.find((day) => day && day >= from && day <= to) ?? from;
  });

  return {
    tabbableDay,
    focused: (day: AgendaDayKey) => {
      focusedDay.value = day;
    },
    key(event: KeyboardEvent, cell: YearPlannerCell): boolean {
      if (!cell.day || !isYearFocusKey(event.key)) return false;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return false;
      const target = moveYearFocus(cell.day, event.key, year.value);
      scroller.value
        ?.querySelector<HTMLElement>(`[${DAY_ATTRIBUTE}="${target}"]`)
        ?.focus();
      return true;
    },
  };
}

/**
 * The state of the year view: the planner of the range's year, the day in the
 * tab order and the keys that move it, the click and the press of a day, the
 * days the drag preview covers, and what the drag engine reads of the point
 * under the pointer. `scroller` is the element holding the cells.
 */
export function useAgendaYear(
  ctx: AgendaContext,
  scroller: Ref<HTMLElement | null>,
): AgendaYearState {
  const year = computed(() => parseDayKey(ctx.range.value.from).year);
  const planner = computed(() =>
    buildYearPlanner({
      year: year.value,
      today: ctx.today.value,
      occurrences: ctx.occurrences.value,
    }),
  );
  const { t } = useI18n();
  const labelOf = (cell: YearPlannerCell): string => {
    if (!cell.day) return "";
    const day = ctx.format.day(cell.day, "long");
    if (!cell.occurrences.length) return day;
    const events = cell.occurrences.map(({ event }) => event.title).join(", ");
    return t("dms.agenda.year.day_events", { day, events });
  };

  return {
    planner,
    previewDays: useYearPreview(ctx),
    labelOf,
    ...useYearPointer(ctx),
    ...useYearFocus(ctx, scroller, year),
    resolve: dayAt,
  };
}
