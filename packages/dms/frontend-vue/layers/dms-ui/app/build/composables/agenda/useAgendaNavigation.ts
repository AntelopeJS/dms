import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import type {
  AgendaView,
  AgendaViewType,
} from "../../../types/full-agenda.generated";
import type {
  AgendaDayKey,
  AgendaRange,
  FullAgendaOptions,
  ResolvedAgendaView,
} from "./agendaModel";
import {
  buildAgendaRange,
  compactAgendaView,
  resolveAgendaViews,
  startsOnShownDay,
  stepAnchor,
  visibleDay,
} from "./agendaRange";
import { itemAt } from "./agendaAt";
import { zonedDayKey } from "./agendaTime";

const NOW_TICK_MS = 60_000;

export interface AgendaNavigationSetup {
  raw: FullAgendaOptions;
  timeZone: () => string;
  weekStartsOn: () => number;
  compact: ComputedRef<boolean>;
  /** A view's label when it gives none. */
  labelOf: (view: AgendaView) => string;
  /** The view and day the URL names, if any. */
  initialViewId?: string;
  initialDay?: AgendaDayKey;
}

/** The clock of the agenda: the current instant, moved every minute once mounted. */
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
 * The agenda's views, the day its range is built around, and ‹ › Today:
 * the view picked (the day view in a narrow container), and the anchor day.
 */
export function useAgendaNavigation(setup: AgendaNavigationSetup) {
  const { raw } = setup;
  const now = useNow();
  const views = computed(() =>
    resolveAgendaViews(raw.views, raw, setup.labelOf),
  );
  const firstViewId = () => views.value[0]?.id ?? "month";
  const isOffered = (id: string | undefined) =>
    Boolean(id && views.value.some((view) => view.id === id));
  const pickedViewId = ref(
    [setup.initialViewId, raw.initialView].find(isOffered) ?? firstViewId(),
  );
  const pickedView = computed(
    () =>
      views.value.find((view) => view.id === pickedViewId.value) ??
      itemAt(views.value, 0),
  );

  const view = computed<ResolvedAgendaView>(() =>
    setup.compact.value
      ? compactAgendaView(pickedView.value, views.value)
      : pickedView.value,
  );

  const today = computed(() => zonedDayKey(now.value, setup.timeZone()));
  const settle = (day: AgendaDayKey) =>
    startsOnShownDay(view.value) ? visibleDay(day, view.value.hiddenDays) : day;
  const anchor = ref<AgendaDayKey>(settle(setup.initialDay ?? today.value));

  watch(
    () => `${view.value.id}|${view.value.type}|${view.value.hiddenDays.join()}`,
    () => {
      const settled = settle(anchor.value);
      if (settled !== anchor.value) anchor.value = settled;
    },
  );

  const range = computed<AgendaRange>(() =>
    buildAgendaRange(view.value, anchor.value, {
      weekStartsOn: setup.weekStartsOn(),
      timeZone: setup.timeZone(),
      today: today.value,
    }),
  );

  const moveTo = (day: AgendaDayKey) => {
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
    /** The day the agenda opens on without a URL: the URL leaves it out. */
    defaultDay: () => today.value,
    defaultViewId: () => [raw.initialView].find(isOffered) ?? firstViewId(),
    go: (step: 1 | -1) => moveTo(stepAnchor(view.value, anchor.value, step)),
    goToday: () => moveTo(today.value),
    goTo: (day: AgendaDayKey, viewType?: AgendaViewType) => {
      const target = viewType
        ? views.value.find((entry) => entry.type === viewType)
        : undefined;
      if (target) pickedViewId.value = target.id;
      moveTo(day);
    },
  };
}

export type AgendaNavigation = ReturnType<typeof useAgendaNavigation>;
