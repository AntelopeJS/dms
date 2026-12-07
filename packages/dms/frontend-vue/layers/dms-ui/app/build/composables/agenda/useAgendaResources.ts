import { computed, ref, watch, type ComputedRef } from "vue";
import type {
  AgendaResource,
  AgendaResourceGroup,
} from "../../../types/full-agenda.generated";
import type { AgendaOccurrence, ResolvedAgendaView } from "./agendaModel";
import {
  groupResources,
  occurrencesByResource,
  shownAmong,
  toggleHiddenResource,
  togglePickedResource,
  type AgendaResourceSection,
} from "./agendaResources";
import { isResourceView } from "./agendaRange";

/** What the resources of the agenda are drawn from. */
export interface AgendaResourcesSetup {
  /** The resources of the block and of the route's answer, merged by id. */
  resources: ComputedRef<AgendaResource[]>;
  resourceGroups: ComputedRef<AgendaResourceGroup[]>;
  view: ComputedRef<ResolvedAgendaView>;
  /** The occurrences of the range, the legend, the search and the facets applied. */
  occurrences: ComputedRef<AgendaOccurrence[]>;
}

function toggled(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The groups declared `collapsed`, folded as they first appear (the route may answer them later). */
function useFoldedGroups(groups: ComputedRef<AgendaResourceGroup[]>) {
  const folded = ref<Set<string>>(new Set());
  const seen = new Set<string>();
  watch(
    groups,
    (list) => {
      const added = list.filter((group) => !seen.has(group.id));
      for (const group of added) seen.add(group.id);
      const collapsed = added.filter((group) => group.collapsed);
      if (collapsed.length)
        folded.value = new Set([
          ...folded.value,
          ...collapsed.map((group) => group.id),
        ]);
    },
    { immediate: true },
  );
  return folded;
}

/**
 * The resources of an agenda: the ones a `resources` or `timeline` view
 * shows (hidden in the sidebar, or picked there when the view has
 * `resourcesAtOnce`), the folded groups, and the occurrences planned on each
 * shown resource.
 */
export function useAgendaResources(setup: AgendaResourcesSetup) {
  const hidden = ref<Set<string>>(new Set());
  const picks = ref<Map<string, string[]>>(new Map());
  const foldedGroups = useFoldedGroups(setup.resourceGroups);
  const limit = () => setup.view.value.resourcesAtOnce;
  const picked = (): string[] => picks.value.get(setup.view.value.id) ?? [];

  const shownResources = computed(() =>
    shownAmong(setup.resources.value, {
      hidden: hidden.value,
      picked: picked(),
      limit: limit(),
    }),
  );
  const resourceSections: ComputedRef<AgendaResourceSection[]> = computed(() =>
    groupResources(setup.resources.value, setup.resourceGroups.value),
  );
  const shownIds = computed(
    () => new Set(shownResources.value.map((resource) => resource.id)),
  );
  const resourceOccurrences = computed(() =>
    isResourceView(setup.view.value.type)
      ? occurrencesByResource(setup.occurrences.value, shownResources.value)
      : new Map<string, AgendaOccurrence[]>(),
  );

  function toggleResource(id: string): void {
    const max = limit();
    if (max === undefined) {
      hidden.value = toggleHiddenResource(
        hidden.value,
        setup.resources.value,
        id,
      );
      return;
    }
    picks.value = new Map(picks.value).set(
      setup.view.value.id,
      togglePickedResource(picked(), setup.resources.value, max, id),
    );
  }

  return {
    resources: setup.resources,
    resourceGroups: setup.resourceGroups,
    shownResources,
    resourceSections,
    resourceOccurrences,
    isResourceShown: (id: string) => shownIds.value.has(id),
    toggleResource,
    foldedGroups,
    toggleGroup: (id: string) => {
      foldedGroups.value = toggled(foldedGroups.value, id);
    },
  };
}

export type AgendaResources = ReturnType<typeof useAgendaResources>;
