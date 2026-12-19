import { detach } from "../detach";
import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import { refDebounced } from "@vueuse/core";
import { useApiData } from "#dms-core/app/composables/auth/useApiData";
import type {
  CalendarCategory,
  CalendarChange,
  CalendarData,
  CalendarResource,
  CalendarResourceGroup,
  CalendarSaveResponse,
} from "../../../types/calendar.generated";
import { resolveUrlVariables } from "../../utils/urlVariables";
import { useRefreshTriggers } from "../blocks/useRefreshTriggers";
import type {
  CalendarViewRange,
  CalendarOptions,
  ResolvedCalendarView,
} from "./calendarModel";
import type { CalendarQuickFilterValues } from "./calendarFilters";
import {
  calendarFetchQuery,
  applySaveAnswer,
  KEPT_ANSWER_LAYERS,
  layerAnswers,
  mergeById,
  withoutRangeData,
  type CalendarAnswerLayer,
} from "./calendarData";

const SEARCH_DEBOUNCE_MS = 300;

/** What the calendar reads its data with. */
export interface CalendarDataSetup {
  raw: CalendarOptions;
  routeParams: () => Record<string, string> | undefined;
  range: ComputedRef<CalendarViewRange>;
  view: ComputedRef<ResolvedCalendarView>;
  timeZone: () => string;
  search: Ref<string>;
  quickFilterValues: Ref<CalendarQuickFilterValues>;
  /** The state of the block's watch actions: a change reads again. */
  watchKey: () => string;
  /** The calendar knows its view (its width measured): reading waits for it. */
  isReady?: () => boolean;
}

interface CalendarAnswers {
  writes: number;
  layers: CalendarAnswerLayer[];
}

interface CalendarReadTarget {
  local: ShallowRef<CalendarData | null>;
  answers: CalendarAnswers;
  timeZone: () => string;
  drawn: { key: string | null };
  windowFailed: Ref<boolean>;
}

function keepReadsCurrent(
  loaded: ReturnType<typeof useApiData<CalendarData>>,
  keyOf: () => string,
  target: CalendarReadTarget,
): void {
  const { answers } = target;
  const readAt = new Map<string, number>();
  const reread = new Set<string>();
  let running: { key: string; from: number } | null = null;
  watch(
    () => loaded.status.value,
    (status) => {
      if (status === "pending")
        running = { key: keyOf(), from: answers.writes };
    },
    { flush: "sync" },
  );
  watch(
    () => loaded.data.value,
    (fresh) => {
      if (!fresh) return;
      const key = keyOf();
      const isRunning = loaded.status.value === "pending";
      if (running?.key === key && !isRunning) {
        readAt.set(key, running.from);
        running = null;
      }
      const from = readAt.get(key) ?? 0;
      target.drawn.key = key;
      target.windowFailed.value = false;
      target.local.value = layerAnswers(
        fresh,
        answers.layers,
        from,
        target.timeZone(),
      );
      const mark = `${key}#${answers.writes}`;
      if (from >= answers.writes || isRunning || reread.has(mark)) return;
      reread.add(mark);
      detach(loaded.refresh());
    },
    { immediate: true },
  );
  watch(
    () => loaded.error.value,
    (failed) => {
      const key = keyOf();
      const shown = target.local.value;
      if (!failed || shown === null || target.drawn.key === key) return;
      target.drawn.key = key;
      target.windowFailed.value = true;
      target.local.value = withoutRangeData(shown);
    },
  );
}

const EMPTY: CalendarData = { events: [] };

/**
 * The data of a Calendar: `source.fetchUrl` read with the range, view, zone,
 * search (once typing pauses) and quick filters, again on each event of `source.realtimeTopic` and on the page's refreshes. A read in
 * progress keeps the previous data on screen. A save's answer is laid over
 * the data until the next read.
 */
export function useCalendarData(setup: CalendarDataSetup) {
  const { raw } = setup;
  const local = shallowRef<CalendarData | null>(null);
  const route = useDmsRoute();
  const url = computed(() =>
    resolveUrlVariables(raw.source?.fetchUrl, {
      routeParams: setup.routeParams(),
      routeQuery: route.query,
    }),
  );
  const search = refDebounced(setup.search, SEARCH_DEBOUNCE_MS);
  const query = () =>
    calendarFetchQuery({
      range: setup.range.value,
      viewId: setup.view.value.id,
      timeZone: setup.timeZone(),
      search: search.value,
      quickFilterValues: setup.quickFilterValues.value,
    });

  const answers: CalendarAnswers = { writes: 0, layers: [] };
  const windowFailed = ref(false);
  let isLoading: ComputedRef<boolean> = computed(() => false);
  let error: ComputedRef<unknown> = computed(() => null);
  let refresh = async () => {};

  if (raw.source?.fetchUrl) {
    const isReady = setup.isReady ?? (() => true);
    const loaded = useApiData<CalendarData>(
      () => (isReady() ? (url.value ?? null) : null),
      {
        query,
        lazy: true,
        refreshOnPageRefresh: false,
        watch: [setup.watchKey],
      },
    );
    keepReadsCurrent(
      loaded,
      () => `${url.value ?? ""}?${JSON.stringify(query())}`,
      {
        local,
        answers,
        timeZone: setup.timeZone,
        drawn: { key: null },
        windowFailed,
      },
    );
    isLoading = computed(() => loaded.status.value === "pending");
    error = computed(() => loaded.error.value);
    refresh = async () => {
      await loaded.refresh();
    };
    useRefreshTriggers(raw.source.realtimeTopic, refresh);
  }

  const data = computed<CalendarData>(() => local.value ?? EMPTY);
  const categories = computed<CalendarCategory[]>(() =>
    mergeById(raw.categories, data.value.categories),
  );
  const resources = computed<CalendarResource[]>(() =>
    mergeById(raw.resources?.items, data.value.resources),
  );
  const resourceGroups = computed<CalendarResourceGroup[]>(() =>
    mergeById(raw.resources?.groups, data.value.resourceGroups),
  );

  return {
    data,
    /** Something was read (or given): an empty calendar is not one still loading. */
    hasData: computed(() => local.value !== null),
    isLoading,
    error,
    windowFailed: computed(() => windowFailed.value),
    refresh,
    categories,
    resources,
    resourceGroups,
    /** Puts a save's answer on screen until the next read. */
    applyAnswer: (
      response: Partial<CalendarSaveResponse>,
      written: CalendarChange[],
    ) => {
      answers.writes += 1;
      answers.layers.push({ seq: answers.writes, response, written });
      if (answers.layers.length > KEPT_ANSWER_LAYERS) answers.layers.shift();
      local.value = applySaveAnswer(
        data.value,
        response,
        written,
        setup.timeZone(),
      );
    },
  };
}

export type CalendarDataSource = ReturnType<typeof useCalendarData>;
