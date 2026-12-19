import { ref, watch, type Ref } from "vue";
import type { CalendarDayKey, CalendarOptions } from "./calendarModel";
import type { CalendarQuickFilterValues } from "./calendarFilters";
import {
  calendarUrlEntries,
  readCalendarUrlState,
  writeCalendarUrlEntries,
  type CalendarUrlState,
} from "./calendarUrlState";

/** Reads the URL state once, as the calendar opens. */
export function readInitialCalendarUrl(
  raw: CalendarOptions,
  componentId: string,
  viewIds: string[],
  defaults: CalendarUrlState,
): CalendarUrlState {
  const query = useDmsRoute().query;
  const quickFilterFields = (raw.quickFilters ?? []).map(
    (quickFilter) => quickFilter.field,
  );
  return readCalendarUrlState(
    query,
    componentId,
    defaults,
    viewIds,
    quickFilterFields,
  );
}

/** What the filters follow. */
export interface CalendarFilterSetup {
  raw: CalendarOptions;
  componentId: string;
  initial: CalendarUrlState;
  /** What the URL keeps besides the filters. */
  pickedViewId: Ref<string>;
  anchor: Ref<CalendarDayKey>;
  defaultViewId: () => string;
  defaultDay: () => CalendarDayKey;
}

interface CalendarFilterRefs {
  search: Ref<string>;
  quickFilterValues: Ref<CalendarQuickFilterValues>;
  hiddenCategories: Ref<Set<string>>;
}

/**
 * The search, quickFilters and legend of a calendar, kept in the page URL with the
 * view and the day (see `calendarUrlState`).
 */
export function useCalendarFilterState(setup: CalendarFilterSetup) {
  const { initial } = setup;
  const search = ref(initial.search);
  const quickFilterValues = ref<CalendarQuickFilterValues>(
    initial.quickFilters,
  );
  const hiddenCategories = ref<Set<string>>(new Set(initial.hidden));
  keepInUrl(setup, { search, quickFilterValues, hiddenCategories });

  return {
    search,
    quickFilterValues,
    hiddenCategories,
    toggleCategory: (categoryId: string) => {
      const next = new Set(hiddenCategories.value);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      hiddenCategories.value = next;
    },
  };
}

function keepInUrl(setup: CalendarFilterSetup, refs: CalendarFilterRefs): void {
  const quickFilterFields = (setup.raw.quickFilters ?? []).map(
    (quickFilter) => quickFilter.field,
  );
  watch(
    () => ({
      view: setup.pickedViewId.value,
      date: setup.anchor.value,
      search: refs.search.value,
      quickFilters: refs.quickFilterValues.value,
      hidden: [...refs.hiddenCategories.value],
    }),
    (state) =>
      writeCalendarUrlEntries(
        calendarUrlEntries(
          setup.componentId,
          state,
          {
            view: setup.defaultViewId(),
            date: setup.defaultDay(),
            search: "",
            quickFilters: {},
            hidden: [],
          },
          quickFilterFields,
        ),
      ),
    { deep: true },
  );
}
