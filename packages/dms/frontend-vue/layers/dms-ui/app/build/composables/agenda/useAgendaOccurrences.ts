import { computed, type ComputedRef, type Ref } from "vue";
import type {
  AgendaEvent,
  AgendaFacet,
} from "../../../types/full-agenda.generated";
import type {
  AgendaOccurrence,
  AgendaRange,
  ResolvedAgendaOptions,
} from "./agendaModel";
import type { AgendaEditMark } from "./agendaChanges";
import { buildOccurrences } from "./agendaOccurrences";
import {
  countByCalendar,
  filterByLegend,
  filterBySearchAndFacets,
  type AgendaFacetValues,
} from "./agendaFilters";
import { AGENDA_DEFAULT_DURATION_MINUTES } from "./agendaOptions";
import { addDays, dayStartEpoch, zonedDayKey } from "./agendaTime";
import type { AgendaDataSource } from "./useAgendaData";

const UPCOMING_DAYS = 60;

/** What the occurrences are built from. */
export interface AgendaOccurrenceSetup {
  options: ComputedRef<ResolvedAgendaOptions>;
  range: ComputedRef<AgendaRange>;
  source: AgendaDataSource;
  /** The events with the changes not written laid over them, and how each shows. */
  overlay: ComputedRef<{
    events: AgendaEvent[];
    marks: Map<string, AgendaEditMark>;
  }>;
  facets: AgendaFacet[];
  search: Ref<string>;
  facetValues: Ref<AgendaFacetValues>;
  hiddenCalendars: Ref<Set<string>>;
  /** The current instant (what "upcoming" starts from). */
  now: Ref<number>;
}

/**
 * The occurrences of the range (series expanded, changes shown), then the
 * ones the search and facets keep (the legend's counts), then the ones the
 * legend shows.
 */
export function useAgendaOccurrences(setup: AgendaOccurrenceSetup) {
  const { options, range, source } = setup;
  const calendarsById = computed(
    () =>
      new Map(
        source.calendars.value.map((calendar) => [calendar.id, calendar]),
      ),
  );
  const resourcesById = computed(
    () =>
      new Map(
        source.resources.value.map((resource) => [resource.id, resource]),
      ),
  );
  const occurrencesOver = (
    days: Pick<AgendaRange, "from" | "to" | "start" | "end">,
    shownDays?: ReadonlySet<string>,
  ) =>
    buildOccurrences(setup.overlay.value.events, {
      timeZone: options.value.timeZone,
      from: days.from,
      to: days.to,
      start: days.start,
      end: days.end,
      shownDays,
      defaultDurationMinutes: AGENDA_DEFAULT_DURATION_MINUTES,
      editable: options.value.editable,
      detailsContainer: options.value.raw.details?.container ?? "drawer",
      calendars: calendarsById.value,
      resources: resourcesById.value,
      marks: setup.overlay.value.marks,
    });
  const inRange = computed(() =>
    occurrencesOver(
      range.value,
      new Set(range.value.days.map((day) => day.key)),
    ),
  );
  const searched = (occurrences: AgendaOccurrence[]) =>
    filterBySearchAndFacets(occurrences, {
      search: setup.search.value,
      facets: setup.facets,
      facetValues: setup.facetValues.value,
      hiddenCalendars: setup.hiddenCalendars.value,
    });
  const filtered = computed(() => searched(inRange.value));

  function occurrencesIn(from: string, to: string): AgendaOccurrence[] {
    const timeZone = options.value.timeZone;
    const days = {
      from,
      to,
      start: dayStartEpoch(from, timeZone),
      end: dayStartEpoch(addDays(to, 1), timeZone),
    };
    return filterByLegend(
      searched(occurrencesOver(days)),
      setup.hiddenCalendars.value,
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
      filterByLegend(filtered.value, setup.hiddenCalendars.value),
    ),
    calendarCounts: computed(() => countByCalendar(filtered.value)),
  };
}
