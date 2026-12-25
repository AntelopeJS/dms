import {
  computed,
  ref,
  shallowRef,
  watch,
  type Ref,
  type ShallowRef,
} from "vue";
import type { CanvasCamera } from "../../../components/flow-canvas/canvasCamera";
import type { JsonObject } from "../../utils/json";
import type { MockupEntityState, MockupState } from "../../utils/mockup";
import {
  entitiesRows,
  entitiesTables,
  type ExplorerTable,
  type ExplorerView,
} from "../../utils/mockupSchema";
import { withDisplayTitles } from "../../utils/mockupTitles";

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
  /** The table whose neighbourhood alone the diagram shows. */
  isolated: Ref<string | undefined>;
  /** The camera of the diagram on screen, which the shared toolbar drives; undefined while no diagram is drawn. */
  camera: ShallowRef<CanvasCamera | undefined>;
  /**
   * Steps back from the diagram's focus, for Escape: clears the isolation,
   * else the selected table. False when the diagram has neither, or the Data
   * view is on.
   */
  stepBack: () => boolean;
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
 * open and the isolated tables are dropped when the entities no longer include
 * them. The isolation lives here because the diagram unmounts on the switch to
 * the data, and it ends with the explorer.
 */
export function useMockupDatabase(options: DatabaseOptions): MockupDatabase {
  const { processI18n } = useTranslation();
  const entities = computed(() => options.shown.value?.entities ?? []);
  const isAvailable = computed(() => entities.value.length > 0);
  const isOpen = ref(false);
  watch(isAvailable, (isOffered) => {
    if (!isOffered) isOpen.value = false;
  });

  const table = ref<string>();
  const isolated = ref<string>();
  watch(isOpen, () => {
    isolated.value = undefined;
  });
  const view = ref<ExplorerView>("diagram");
  const camera = shallowRef<CanvasCamera>();
  const tables = computed(() => entitiesTables(entities.value));
  const rows = computed(() => entitiesRows(entities.value));
  watch(tables, (now) => {
    const has = (name: string | undefined) =>
      now.some((candidate) => candidate.name === name);
    if (table.value !== undefined && !has(table.value)) table.value = undefined;
    if (isolated.value !== undefined && !has(isolated.value)) {
      isolated.value = undefined;
    }
  });

  const entity = computed(() =>
    entities.value.find((candidate) => candidate.name === table.value),
  );
  const usedBy = computed(() => {
    const titles = new Map(
      withDisplayTitles(options.shown.value?.pages ?? [], (text) =>
        processI18n(text),
      ).map((page) => [page.id, page.title]),
    );
    return (entity.value?.pages ?? []).map((id) => ({
      id,
      title: titles.get(id) ?? id,
    }));
  });

  function stepBack(): boolean {
    if (view.value !== "diagram") return false;
    if (isolated.value !== undefined) {
      isolated.value = undefined;
      return true;
    }
    if (table.value === undefined) return false;
    table.value = undefined;
    return true;
  }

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
    isolated,
    camera,
    stepBack,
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
