import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import type { CalendarViewType } from "../../../types/calendar.generated";
import type {
  CalendarDayKey,
  CalendarViewRange,
  CalendarOptions,
  ResolvedCalendarView,
} from "./calendarModel";
import {
  buildCalendarRange,
  calendarViewDefaults,
  compactCalendarView,
  resolveCalendarViews,
  type CalendarViewLabelSource,
  startsOnShownDay,
  stepAnchor,
  visibleDay,
} from "./calendarRange";
import { itemAt } from "./calendarAt";
import { zonedDayKey } from "./calendarTime";

const NOW_TICK_MS = 60_000;

export interface CalendarNavigationSetup {
  raw: CalendarOptions;
  timeZone: () => string;
  weekStartsOn: () => number;
  compact: ComputedRef<boolean>;
  /** A view's label when it gives none. */
  labelOf: (view: CalendarViewLabelSource) => string;
  /** The view and day the URL names, if any. */
  initialViewId?: string;
  initialDay?: CalendarDayKey;
}

function useNow(): Ref<number> {
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    now.value = Date.now();
    timer = setInterval(() => (now.value = Date.now()), NOW_TICK_MS);
  });
  onBeforeUnmount(() => clearInterval(timer));
  return now;
}

/**
 * The calendar's views, the day its range is built around, and ‹ › Today:
 * the view picked (the day view in a narrow container), and the anchor day.
 */
export function useCalendarNavigation(setup: CalendarNavigationSetup) {
  const { raw } = setup;
  const now = useNow();
  const views = computed(() =>
    resolveCalendarViews(raw.views, calendarViewDefaults(raw), setup.labelOf),
  );
  const firstViewId = () => views.value[0]?.id ?? "month";
  const isOffered = (id: string | undefined) =>
    Boolean(id && views.value.some((view) => view.id === id));
  const pickedViewId = ref(
    [setup.initialViewId, raw.defaultView].find(isOffered) ?? firstViewId(),
  );
  const pickedView = computed(
    () =>
      views.value.find((view) => view.id === pickedViewId.value) ??
      itemAt(views.value, 0),
  );

  const view = computed<ResolvedCalendarView>(() =>
    setup.compact.value
      ? compactCalendarView(pickedView.value, views.value)
      : pickedView.value,
  );

  const today = computed(() => zonedDayKey(now.value, setup.timeZone()));
  const settle = (day: CalendarDayKey) =>
    startsOnShownDay(view.value) ? visibleDay(day, view.value.hiddenDays) : day;
  const anchor = ref<CalendarDayKey>(settle(setup.initialDay ?? today.value));

  watch(
    () => `${view.value.id}|${view.value.type}|${view.value.hiddenDays.join()}`,
    () => {
      const settled = settle(anchor.value);
      if (settled !== anchor.value) anchor.value = settled;
    },
  );

  const range = computed<CalendarViewRange>(() =>
    buildCalendarRange(view.value, anchor.value, {
      weekStartsOn: setup.weekStartsOn(),
      timeZone: setup.timeZone(),
      today: today.value,
    }),
  );

  const moveTo = (day: CalendarDayKey) => {
    anchor.value = settle(day);
  };

  function setView(id: string): void {
    if (isOffered(id)) pickedViewId.value = id;
  }

  return {
    now,
    views,
    view,
    pickedViewId,
    setView,
    anchor,
    range,
    today,
    /** The day the calendar opens on without a URL: the URL leaves it out. */
    defaultDay: () => settle(today.value),
    defaultViewId: () => [raw.defaultView].find(isOffered) ?? firstViewId(),
    go: (step: 1 | -1) => moveTo(stepAnchor(view.value, anchor.value, step)),
    goToday: () => moveTo(today.value),
    goTo: (day: CalendarDayKey, viewType?: CalendarViewType) => {
      const target = viewType
        ? views.value.find((entry) => entry.type === viewType)
        : undefined;
      if (target) pickedViewId.value = target.id;
      moveTo(day);
    },
  };
}

export type CalendarNavigation = ReturnType<typeof useCalendarNavigation>;
