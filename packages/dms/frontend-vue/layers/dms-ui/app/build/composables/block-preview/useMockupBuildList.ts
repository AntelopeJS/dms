import { computed, ref, watch, type Ref } from "vue";
import {
  type BuildGroup,
  type BuildListPage,
  buildListOf,
  pageInProgress,
} from "../../utils/mockupBuildList";
import type { BuildPlan, BuildPlanComment } from "../../utils/mockupBuildPlan";
import type { MockupBuildRun } from "../../utils/mockupBuildRun";
import type { MockupModule } from "../../utils/mockup";
import type { MockupEntityState } from "../../utils/mockupEntities";

/** What the build page shows beside its list: an entry of the list, by its kind and its id. */
export interface BuildPick {
  kind: "page" | "model" | "module" | "comment";
  id: string;
}

export type BuildEntry =
  | { kind: "page"; id: string; page: BuildListPage }
  | { kind: "model"; id: string; model: MockupEntityState }
  | { kind: "module"; id: string; module: MockupModule }
  | { kind: "comment"; id: string; comment: BuildPlanComment };

interface BuildListSource {
  plan: Readonly<Ref<BuildPlan>>;
  run: Readonly<Ref<MockupBuildRun | null | undefined>>;
  models: Readonly<Ref<readonly MockupEntityState[]>>;
  modules: Readonly<Ref<readonly MockupModule[]>>;
  comments: Readonly<Ref<readonly BuildPlanComment[]>>;
}

/**
 * The list of the build page and the entry picked in it: the pages by group,
 * filtered by one group or not, then, before a build and unfiltered, the data
 * models, the modules and the open comments. The first page is picked until
 * the user picks another entry, and again once the one picked is gone. During
 * a build the pick follows the page the agent works on, until the user picks
 * another or steps to one; `follow` has it follow again, and so does the next
 * build. It outlives the view, so coming back to the build page finds it as it
 * was left.
 */
export function useMockupBuildList(source: BuildListSource) {
  const { plan, run, models, modules, comments } = source;
  const asked = ref<BuildGroup>();
  const chosen = ref<BuildPick>();
  const isFollowing = ref(true);
  const isPickOpen = ref(false);

  const everyGroup = computed(() => buildListOf(plan.value, run.value));
  const filter = computed(() =>
    everyGroup.value.some(({ group }) => group === asked.value)
      ? asked.value
      : undefined,
  );
  const groups = computed(() =>
    everyGroup.value.filter(
      ({ group }) => filter.value === undefined || group === filter.value,
    ),
  );
  const shownPages = computed(() => groups.value.flatMap(({ pages }) => pages));
  const hasOthers = computed(() => !run.value && filter.value === undefined);
  const current = computed(() => pageInProgress(run.value));

  function entryOf({ kind, id }: BuildPick): BuildEntry | undefined {
    if (kind === "page") {
      const page = everyGroup.value
        .flatMap(({ pages }) => pages)
        .find((entry) => entry.id === id);
      return page && { kind, id, page };
    }
    if (run.value) return undefined;
    if (kind === "model") {
      const model = models.value.find(({ name }) => name === id);
      return model && { kind, id, model };
    }
    if (kind === "module") {
      const module = modules.value.find((entry) => entry.id === id);
      return module && { kind, id, module };
    }
    const comment = comments.value.find((entry) => entry.id === id);
    return comment && { kind, id, comment };
  }

  const picked = computed((): BuildEntry | undefined => {
    const [first] = shownPages.value;
    return (
      (chosen.value && entryOf(chosen.value)) ??
      (first && { kind: "page", id: first.id, page: first })
    );
  });
  const position = computed(() => {
    const entry = picked.value;
    return entry?.kind === "page"
      ? shownPages.value.findIndex(({ id }) => id === entry.id)
      : -1;
  });

  function choosePage(id: string | undefined): void {
    if (id !== undefined) chosen.value = { kind: "page", id };
  }

  watch(
    () => run.value?.startedAt,
    () => {
      isFollowing.value = true;
    },
  );
  watch(
    current,
    (page) => {
      if (isFollowing.value) choosePage(page);
    },
    { immediate: true },
  );

  function pick(entry: BuildPick): void {
    chosen.value = entry;
    isPickOpen.value = true;
    isFollowing.value &&= entry.kind === "page" && entry.id === current.value;
    if (entry.kind !== "page") asked.value = undefined;
  }

  function neighbour(offset: -1 | 1): BuildListPage | undefined {
    return position.value === -1
      ? undefined
      : shownPages.value[position.value + offset];
  }

  function step(offset: -1 | 1): void {
    const page = neighbour(offset);
    if (page) pick({ kind: "page", id: page.id });
  }

  return {
    everyGroup,
    groups,
    filter,
    /** Shows the pages of `group` alone, or every entry, and picks the first shown when the page picked is left out. */
    filterBy: (group: BuildGroup | undefined): void => {
      asked.value = group;
      isPickOpen.value = false;
      const [first] = shownPages.value;
      if (position.value !== -1 || !first) return;
      pick({ kind: "page", id: first.id });
      isPickOpen.value = false;
    },
    hasOthers,
    picked,
    pick,
    step,
    canStep: (offset: -1 | 1): boolean => neighbour(offset) !== undefined,
    /** Whether the entry picked covers the list where both do not fit. */
    isPickOpen,
    isFollowing: computed(() => isFollowing.value),
    follow: (): void => {
      isFollowing.value = true;
      choosePage(current.value);
    },
  };
}
