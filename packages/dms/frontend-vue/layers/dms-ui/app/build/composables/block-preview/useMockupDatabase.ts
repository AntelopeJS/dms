import { computed, ref, watch, type Ref, type WritableComputedRef } from "vue";
import type { MockupEntityState, MockupState } from "../../utils/mockup";
import {
  entitiesSource,
  entitiesSpec,
  type SchemaExplorerSource,
  type SchemaExplorerView,
} from "../../utils/mockupSchema";

/** Where the explorer reads its schema: the spec's entities, or the database the spec connects to. */
export type MockupDatabaseSource = "spec" | "connection";

/** A tab of the explorer: the diagram and the data browser are the schema explorer's two views. */
export type MockupDatabaseTab = SchemaExplorerView | "json";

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
 * The DB explorer of a mockup: its data model, drawn as a diagram and
 * browsed as data. It is on screen over the canvas while open, and offered
 * only when the state on screen has entities or a connection.
 */
export interface MockupDatabase {
  /** Whether the state on screen has a data model to show: entities, or a connection to introspect. */
  isAvailable: Readonly<Ref<boolean>>;
  isOpen: Readonly<Ref<boolean>>;
  toggle: () => void;
  close: () => void;
  /** The sources to pick from, in the toggle's order; the toggle shows when there are two. */
  sources: Readonly<Ref<MockupDatabaseSource[]>>;
  /** The source on screen: the one picked, else the introspected database when the spec has a connection, else the spec's entities. */
  source: WritableComputedRef<MockupDatabaseSource>;
  /** The tabs, in order: Entities JSON only when the spec has entities. */
  tabs: Readonly<Ref<MockupDatabaseTab[]>>;
  tab: WritableComputedRef<MockupDatabaseTab>;
  /** The explorer's view: the tab, while it is the diagram or the data. */
  view: WritableComputedRef<SchemaExplorerView>;
  /** The table the explorer has open, by name. */
  table: Ref<string | undefined>;
  explorerSource: Readonly<Ref<SchemaExplorerSource>>;
  /** The spec's entities as `spec.json` writes them, pretty-printed. */
  json: Readonly<Ref<string>>;
  /** The entity of the open table, while the source is the spec's. */
  entity: Readonly<Ref<MockupEntityState | undefined>>;
  /** The pages holding a fixture of {@link entity}, in the spec's order. */
  usedBy: Readonly<Ref<MockupDatabasePage[]>>;
  /** Closes the explorer and opens the page `id`. */
  openPage: (id: string) => void;
}

/**
 * The state of the DB explorer: whether it is open, the source, the tab and
 * the table it is on. The source defaults to the introspected database when
 * the spec has a connection, else to the spec's entities, and a source or a
 * tab the state on screen no longer offers falls back to the default, so a
 * past version without entities never leaves the explorer on a dead choice.
 */
export function useMockupDatabase(options: DatabaseOptions): MockupDatabase {
  const entities = computed(() => options.shown.value?.entities ?? []);
  const connection = computed(() => options.shown.value?.connection);
  const hasEntities = computed(() => entities.value.length > 0);
  const isAvailable = computed(
    () => hasEntities.value || connection.value !== undefined,
  );
  const isOpen = ref(false);
  watch(isAvailable, (isOffered) => {
    if (!isOffered) isOpen.value = false;
  });

  const sources = computed(() => {
    const offered: MockupDatabaseSource[] = [];
    if (hasEntities.value) offered.push("spec");
    if (connection.value !== undefined) offered.push("connection");
    return offered;
  });
  const pickedSource = ref<MockupDatabaseSource>();
  const source = computed<MockupDatabaseSource>({
    get() {
      const picked = pickedSource.value;
      if (picked !== undefined && sources.value.includes(picked)) return picked;
      return connection.value === undefined ? "spec" : "connection";
    },
    set: (next) => {
      pickedSource.value = next;
    },
  });
  const table = ref<string>();
  watch(source, () => {
    table.value = undefined;
  });
  watch(entities, (now) => {
    const open = table.value;
    if (source.value !== "spec" || open === undefined) return;
    if (!now.some((candidate) => candidate.name === open)) {
      table.value = undefined;
    }
  });

  const tabs = computed((): MockupDatabaseTab[] =>
    hasEntities.value ? ["diagram", "data", "json"] : ["diagram", "data"],
  );
  const pickedTab = ref<MockupDatabaseTab>("diagram");
  const tab = computed<MockupDatabaseTab>({
    get: () =>
      tabs.value.includes(pickedTab.value) ? pickedTab.value : "diagram",
    set: (next) => {
      pickedTab.value = next;
    },
  });
  const view = computed<SchemaExplorerView>({
    get: () => (tab.value === "data" ? "data" : "diagram"),
    set: (next) => {
      tab.value = next;
    },
  });

  const explorerSource = computed((): SchemaExplorerSource => {
    const connected = connection.value;
    return source.value === "connection" && connected !== undefined
      ? { kind: "connection", connection: connected }
      : entitiesSource(entities.value);
  });
  const entity = computed(() =>
    source.value === "spec"
      ? entities.value.find((candidate) => candidate.name === table.value)
      : undefined,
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
    sources,
    source,
    tabs,
    tab,
    view,
    table,
    explorerSource,
    json: computed(() => JSON.stringify(entitiesSpec(entities.value), null, 2)),
    entity,
    usedBy,
    openPage: (id) => {
      close();
      options.openPage(id);
    },
  };
}
