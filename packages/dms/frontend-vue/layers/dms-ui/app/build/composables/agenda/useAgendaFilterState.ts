import { ref, watch, type Ref } from "vue";
import type { AgendaDayKey, FullAgendaOptions } from "./agendaModel";
import type { AgendaFacetValues } from "./agendaFilters";
import {
  agendaUrlEntries,
  readAgendaUrlState,
  writeAgendaUrlEntries,
  type AgendaUrlState,
} from "./agendaUrlState";

/** Reads the URL state once, as the agenda opens. */
export function readInitialAgendaUrl(
  raw: FullAgendaOptions,
  componentId: string,
  viewIds: string[],
  defaults: AgendaUrlState,
): AgendaUrlState {
  const query = useDmsRoute().query;
  const facetIds = (raw.facets ?? []).map((facet) => facet.id);
  return readAgendaUrlState(query, componentId, defaults, viewIds, facetIds);
}

/** What the filters follow. */
export interface AgendaFilterSetup {
  raw: FullAgendaOptions;
  componentId: string;
  initial: AgendaUrlState;
  /** What the URL keeps besides the filters. */
  pickedViewId: Ref<string>;
  anchor: Ref<AgendaDayKey>;
  defaultViewId: () => string;
  defaultDay: () => AgendaDayKey;
}

interface AgendaFilterRefs {
  search: Ref<string>;
  facetValues: Ref<AgendaFacetValues>;
  hiddenCalendars: Ref<Set<string>>;
}

/**
 * The search, facets and legend of an agenda, kept in the page URL with the
 * view and the day (see `agendaUrlState`).
 */
export function useAgendaFilterState(setup: AgendaFilterSetup) {
  const { initial } = setup;
  const search = ref(initial.search);
  const facetValues = ref<AgendaFacetValues>(initial.facets);
  const hiddenCalendars = ref<Set<string>>(new Set(initial.hidden));
  keepInUrl(setup, { search, facetValues, hiddenCalendars });

  return {
    search,
    facetValues,
    hiddenCalendars,
    toggleCalendar: (calendarId: string) => {
      const next = new Set(hiddenCalendars.value);
      if (next.has(calendarId)) next.delete(calendarId);
      else next.add(calendarId);
      hiddenCalendars.value = next;
    },
  };
}

/** Writes the view, day, search, facets and legend in the URL as they change. */
function keepInUrl(setup: AgendaFilterSetup, refs: AgendaFilterRefs): void {
  const facetIds = (setup.raw.facets ?? []).map((facet) => facet.id);
  watch(
    () => ({
      view: setup.pickedViewId.value,
      date: setup.anchor.value,
      search: refs.search.value,
      facets: refs.facetValues.value,
      hidden: [...refs.hiddenCalendars.value],
    }),
    (state) =>
      writeAgendaUrlEntries(
        agendaUrlEntries(
          setup.componentId,
          state,
          {
            view: setup.defaultViewId(),
            date: setup.defaultDay(),
            search: "",
            facets: {},
            hidden: [],
          },
          facetIds,
        ),
      ),
    { deep: true },
  );
}
