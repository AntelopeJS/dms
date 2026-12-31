import { useStorage } from "@vueuse/core";
import type { CommandPaletteGroup, CommandPaletteItem } from "@nuxt/ui";
import { computed, ref, shallowRef, watch, type Ref } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import {
  COMMAND_PALETTE_SEARCH_TEXT_KEY,
  hideSearchTextMatches,
} from "../../../utils/commandPaletteSearchText";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupAnnotation } from "../../utils/mockupAnnotations";
import { withConvertedSketches } from "../../utils/mockupAtomUsage";
import type { MockupBlockType } from "../../utils/mockupCatalog";
import type { MockupMode } from "../../utils/mockupModes";
import {
  byMockupSearchKind,
  isRecentTarget,
  mockupSearchGroups,
  mockupSearchIndex,
  recordRecentTarget,
  type MockupSearchByKind,
  type MockupSearchEntry,
  type MockupSearchTarget,
} from "../../utils/mockupSearch";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import {
  selectionCard,
  selectionOfCard,
  type ComponentsCanvas,
} from "./useComponentsCanvas";
import type { MockupDatabase } from "./useMockupDatabase";
import { useCardTitle } from "./useCardTitle";
import { useMockupGoTo } from "./useMockupGoTo";
import { useProjectCompositions } from "./useProjectCompositions";

const RECENTS_STORAGE_PREFIX = "dms:mockup-search-recents:";

const GROUP_KEY = "dms.mockup.search.group_";

/** What the mockup's search reads of the workbench and moves in it. */
export interface MockupSearchWorkbench {
  name: string;
  $authFetch: (url: string) => Promise<JsonValue>;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  pages: Readonly<
    Ref<readonly Pick<MockupPageState, "id" | "title" | "paths" | "space">[]>
  >;
  /** The space the diagram shows, whose pages alone the search lists; none lists every page. */
  space: Readonly<Ref<string | undefined>>;
  catalog: {
    byType: Readonly<Ref<ReadonlyMap<string, MockupBlockType>>>;
  };
  session: { annotations: Readonly<Ref<readonly MockupAnnotation[]>> };
  mode: Ref<MockupMode>;
  openPage: (id: string) => void;
  pageIndex: Readonly<Ref<number>>;
  viewedPage: Readonly<Ref<{ id: string } | undefined>>;
  isOverview: Readonly<Ref<boolean>>;
  editing: { selection: Ref<string | undefined> };
  database: Pick<MockupDatabase, "isOpen" | "toggle" | "table" | "tables"> & {
    openPage: (id: string) => void;
  };
  components: Pick<ComponentsCanvas, "cards" | "select" | "selected"> & {
    focusNode: Ref<string | undefined>;
  };
  pins: { openId: Ref<string | undefined> };
}

/** The search of one mockup: whether it shows, what is typed in it, and the groups it lists for that. */
export interface MockupSearch {
  isOpen: Ref<boolean>;
  searchTerm: Ref<string>;
  groups: Readonly<Ref<CommandPaletteGroup[]>>;
  open: () => void;
  /**
   * What the Design system tab sets while it shows, to take the keyboard for
   * its canvas once a pick of a component closes the search, where the
   * dialog would give it back to the control that opened it.
   */
  takeKeyboard: Ref<(() => void) | undefined>;
  /** The dialog's `closeAutoFocus`: after a pick of a component, leaves the keyboard to {@link MockupSearch.takeKeyboard}. */
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * Where each kind of result takes the person, and what it selects there:
 * the page opened in the builder, the block selected on it, the component's
 * card selected with the camera moved to it, the database view on the table,
 * the comment's card opened on its page.
 */
function navigationOf(
  workbench: MockupSearchWorkbench,
): MockupSearchByKind<void> {
  const { mode, database, components, pins } = workbench;
  const goTo = useMockupGoTo({
    mode,
    openPage: database.openPage,
    pageIndex: workbench.pageIndex,
    spec: workbench.spec,
    pages: workbench.pages,
    selection: workbench.editing.selection,
  });
  return {
    page: ({ page }) => goTo({ page }),
    block: ({ page, pointer }) => goTo({ page, pointer }),
    usedIn: ({ page, pointer }) =>
      goTo({ page, ...(pointer !== undefined && { pointer }) }),
    component: ({ card }) => {
      mode.value = "design";
      components.focusNode.value = undefined;
      components.select(selectionOfCard(card));
    },
    table: ({ table }) => {
      mode.value = "pages";
      database.table.value = table;
      if (!database.isOpen.value) database.toggle();
    },
    comment: ({ page, note }) => {
      goTo({ page });
      pins.openId.value = note;
    },
  };
}

/** The targets last opened in this mockup, newest first, kept across visits. */
function useRecents(workbench: MockupSearchWorkbench) {
  const stored = useStorage<unknown[]>(
    `${RECENTS_STORAGE_PREFIX}${workbench.name}`,
    [],
    undefined,
    { writeDefaults: false },
  );
  const list = computed(() => stored.value.filter(isRecentTarget));

  function record(target: MockupSearchTarget): void {
    stored.value = recordRecentTarget(list.value, target);
  }

  const { mode, database, components, viewedPage, isOverview } = workbench;
  const page = computed(() =>
    isOverview.value || mode.value !== "pages"
      ? undefined
      : viewedPage.value?.id,
  );
  watch(
    page,
    (id) => {
      if (id !== undefined) record({ kind: "page", page: id });
    },
    { immediate: true },
  );
  watch(
    () => components.selected.value && selectionCard(components.selected.value),
    (card) => {
      if (card) record({ kind: "component", card });
    },
    { immediate: true },
  );
  watch(database.table, (table) => {
    if (table !== undefined) record({ kind: "table", table });
  });
  return list;
}

function itemOf(
  entry: MockupSearchEntry,
  select: (target: MockupSearchTarget) => void,
): CommandPaletteItem {
  return {
    id: entry.id,
    label: entry.label,
    ...(entry.suffix !== undefined && { suffix: entry.suffix }),
    icon: entry.icon,
    ...(entry.searchText !== undefined && {
      [COMMAND_PALETTE_SEARCH_TEXT_KEY]: entry.searchText,
    }),
    onSelect: () => select(entry.target),
  };
}

/**
 * The search of a mockup: what Ctrl K opens inside it, over the mockup's own
 * pages, blocks, components, tables and comments. Each result goes to the
 * thing and selects it. What the person opens, by search or not, is kept as
 * the recent list the search shows while nothing is typed.
 */
export function useMockupSearch(
  workbench: MockupSearchWorkbench,
): MockupSearch {
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  const titleOf = useCardTitle();
  const isOpen = ref(false);
  const searchTerm = ref("");
  const navigation = navigationOf(workbench);
  const recents = useRecents(workbench);
  const listed = useProjectCompositions(workbench.$authFetch, isOpen);

  const compositions = computed(() => {
    const { spec } = workbench;
    const all = spec.value
      ? withConvertedSketches(listed.list.value, spec.value)
      : listed.list.value;
    return all.map(({ name }) => name);
  });

  const inSpace = computed(() => {
    const space = workbench.space.value;
    if (space === undefined) return undefined;
    const spaces = new Map(
      workbench.pages.value.map((page) => [page.id, page.space]),
    );
    return (page: string) => {
      const pageSpace = spaces.get(page);
      return pageSpace === undefined || pageSpace === space;
    };
  });

  const entries = computed(() =>
    mockupSearchIndex({
      pages: workbench.pages.value,
      spec: workbench.spec.value,
      blockName: (type) => {
        const name = workbench.catalog.byType.value.get(type)?.meta.name;
        return name === undefined ? undefined : processI18n(name);
      },
      cards: workbench.components.cards.value.list,
      cardTitle: titleOf,
      compositions: compositions.value,
      tables: workbench.database.tables.value,
      notes: workbench.session.annotations.value,
      labels: {
        localize: processI18n,
        componentKind: (kind) =>
          t(`dms.mockup.design_system.jump_kind_${kind}`),
        table: t("dms.mockup.search.table"),
      },
      ...(inSpace.value && { inSpace: inSpace.value }),
    }),
  );

  const takeKeyboard = shallowRef<() => void>();
  let isComponentPicked = false;

  function select(target: MockupSearchTarget): void {
    isComponentPicked = target.kind === "component";
    byMockupSearchKind(navigation, target);
  }

  function onCloseAutoFocus(event: Event): void {
    const take = isComponentPicked ? takeKeyboard.value : undefined;
    isComponentPicked = false;
    if (!take) return;
    event.preventDefault();
    take();
  }

  const groups = computed((): CommandPaletteGroup[] =>
    isOpen.value
      ? mockupSearchGroups(entries.value, recents.value, searchTerm.value).map(
          ({ id, entries: found }) =>
            hideSearchTextMatches({
              id: `mockup-search-${id}`,
              label: t(`${GROUP_KEY}${id}`),
              ignoreFilter: id === "usedIn",
              items: found.map((entry) => itemOf(entry, select)),
            }),
        )
      : [],
  );

  return {
    isOpen,
    searchTerm,
    groups,
    open: () => {
      isOpen.value = true;
    },
    takeKeyboard,
    onCloseAutoFocus,
  };
}
