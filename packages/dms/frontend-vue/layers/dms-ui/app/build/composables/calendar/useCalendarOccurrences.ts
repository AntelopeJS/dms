import { computed, type ComputedRef, type Ref } from "vue";
import type {
  CalendarEvent,
  CalendarQuickFilter,
} from "../../../types/calendar.generated";
import type {
  CalendarOccurrence,
  CalendarViewRange,
  ResolvedCalendarOptions,
} from "./calendarModel";
import type { CalendarEditMark } from "./calendarChanges";
import { buildOccurrences } from "./calendarOccurrences";
import {
  countByCategory,
  filterByLegend,
  filterBySearchAndQuickFilters,
  type CalendarQuickFilterValues,
} from "./calendarFilters";
import { CALENDAR_DEFAULT_DURATION_MINUTES } from "./calendarOptions";
import { addDays, dayStartEpoch, zonedDayKey } from "./calendarTime";
import type { CalendarDataSource } from "./useCalendarData";

const UPCOMING_DAYS = 60;

/** What the occurrences are built from. */
export interface CalendarOccurrenceSetup {
  options: ComputedRef<ResolvedCalendarOptions>;
  range: ComputedRef<CalendarViewRange>;
  source: CalendarDataSource;
  /** The events with the changes not written laid over them, and how each shows. */
  overlay: ComputedRef<{
    events: CalendarEvent[];
    marks: Map<string, CalendarEditMark>;
  }>;
  quickFilters: CalendarQuickFilter[];
  search: Ref<string>;
  quickFilterValues: Ref<CalendarQuickFilterValues>;
  hiddenCategories: Ref<Set<string>>;
  /** The current instant (what "upcoming" starts from). */
  now: Ref<number>;
}

/**
 * The occurrences of the range (series expanded, changes shown), then the
 * ones the search and quickFilters keep (the legend's counts), then the ones the
 * legend shows.
 */
export function useCalendarOccurrences(setup: CalendarOccurrenceSetup) {
  const { options, range, source } = setup;
  const categoriesById = computed(
    () =>
      new Map(
        source.categories.value.map((category) => [category.id, category]),
      ),
  );
  const resourcesById = computed(
    () =>
      new Map(
        source.resources.value.map((resource) => [resource.id, resource]),
      ),
  );
  const occurrencesOver = (
    days: Pick<CalendarViewRange, "from" | "to" | "start" | "end">,
    shownDays?: ReadonlySet<string>,
  ) =>
    buildOccurrences(setup.overlay.value.events, {
      timeZone: options.value.timeZone,
      from: days.from,
      to: days.to,
      start: days.start,
      end: days.end,
      shownDays,
      defaultDurationMinutes: CALENDAR_DEFAULT_DURATION_MINUTES,
      editable: options.value.editable,
      detailsContainer:
        options.value.raw.editing?.details?.container ?? "drawer",
      categories: categoriesById.value,
      resources: resourcesById.value,
      marks: setup.overlay.value.marks,
    });
  const inRange = computed(() =>
    occurrencesOver(
      range.value,
      new Set(range.value.days.map((day) => day.key)),
    ),
  );
  const searched = (occurrences: CalendarOccurrence[]) =>
    filterBySearchAndQuickFilters(occurrences, {
      search: setup.search.value,
      quickFilters: setup.quickFilters,
      quickFilterValues: setup.quickFilterValues.value,
      hiddenCategories: setup.hiddenCategories.value,
    });
  const filtered = computed(() => searched(inRange.value));

  function occurrencesIn(from: string, to: string): CalendarOccurrence[] {
    const timeZone = options.value.timeZone;
    const days = {
      from,
      to,
      start: dayStartEpoch(from, timeZone),
      end: dayStartEpoch(addDays(to, 1), timeZone),
    };
    return filterByLegend(
      searched(occurrencesOver(days)),
      setup.hiddenCategories.value,
    );
  }

  return {
    occurrencesIn,
    upcoming: computed(() => {
      const now = setup.now.value;
      const today = zonedDayKey(now, options.value.timeZone);
      return occurrencesIn(today, addDays(today, UPCOMING_DAYS)).filter(
        (occurrence) => occurrence.end > now,
      );
    }),
    occurrences: computed(() =>
      filterByLegend(filtered.value, setup.hiddenCategories.value),
    ),
    categoryCounts: computed(() => countByCategory(filtered.value)),
  };
}
