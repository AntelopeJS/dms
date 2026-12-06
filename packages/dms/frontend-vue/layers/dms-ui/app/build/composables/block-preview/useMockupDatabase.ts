import { computed, ref, watch, type Ref } from "vue";
import type { JsonObject } from "../../utils/json";
import type { MockupEntityState, MockupState } from "../../utils/mockup";
import {
  entitiesRows,
  entitiesTables,
  type ExplorerTable,
  type ExplorerView,
} from "../../utils/mockupSchema";

interface DatabaseOptions {
  /** The state on screen: the previewed version's, else the current one's. */
  shown: Readonly<Ref<MockupState | undefined>>;
  /** Opens the page `id` of the mockup. */
  openPage: (id: string) => void;
}

/** A page that holds a fixture of an entity. */
export interface MockupDatabasePage {
  id: string;
  title: string;
}

/**
 * The DB explorer of a mockup: its entities, drawn as a diagram and browsed
 * as data. It is on screen over the canvas while open, and offered only when
 * the state on screen has entities.
 */
export interface MockupDatabase {
  /** Whether the state on screen has entities to show. */
  isAvailable: Readonly<Ref<boolean>>;
  isOpen: Readonly<Ref<boolean>>;
  toggle: () => void;
  close: () => void;
  /** The view on screen, which the explorer's Diagram/Data switch moves. */
  view: Ref<ExplorerView>;
  /** The table the explorer has open, by name. */
  table: Ref<string | undefined>;
  /** The tables of the spec's entities. */
  tables: Readonly<Ref<ExplorerTable[]>>;
  /** The rows of each table of the spec's entities, by table name. */
  rows: Readonly<Ref<Record<string, JsonObject[]>>>;
  /** The entity of the open table. */
  entity: Readonly<Ref<MockupEntityState | undefined>>;
  /** The pages holding a fixture of {@link entity}, in the spec's order. */
  usedBy: Readonly<Ref<MockupDatabasePage[]>>;
  /** Closes the explorer and opens the page `id`. */
  openPage: (id: string) => void;
}

/**
 * The state of the DB explorer: whether it is open, the view and the table it
 * is on. It closes when the state on screen no longer has entities, and the
 * open table is dropped when the entities no longer include it.
 */
export function useMockupDatabase(options: DatabaseOptions): MockupDatabase {
  const entities = computed(() => options.shown.value?.entities ?? []);
  const isAvailable = computed(() => entities.value.length > 0);
  const isOpen = ref(false);
  watch(isAvailable, (isOffered) => {
    if (!isOffered) isOpen.value = false;
  });

  const table = ref<string>();
  const view = ref<ExplorerView>("diagram");
  const tables = computed(() => entitiesTables(entities.value));
  const rows = computed(() => entitiesRows(entities.value));
  watch(tables, (now) => {
    const open = table.value;
    if (
      open !== undefined &&
      !now.some((candidate) => candidate.name === open)
    ) {
      table.value = undefined;
    }
  });

  const entity = computed(() =>
    entities.value.find((candidate) => candidate.name === table.value),
  );
  const usedBy = computed(() => {
    const titles = new Map(
      (options.shown.value?.pages ?? []).map((page) => [page.id, page.title]),
    );
    return (entity.value?.pages ?? []).map((id) => ({
      id,
      title: titles.get(id) ?? id,
    }));
  });

  function close(): void {
    isOpen.value = false;
  }

  return {
    isAvailable,
    isOpen,
    toggle: () => {
      isOpen.value = !isOpen.value && isAvailable.value;
    },
    close,
    view,
    table,
    tables,
    rows,
    entity,
    usedBy,
    openPage: (id) => {
      close();
      options.openPage(id);
    },
  };
}
