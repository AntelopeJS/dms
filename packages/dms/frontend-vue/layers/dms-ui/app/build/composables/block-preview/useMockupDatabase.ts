import { computed, ref, watch, type Ref, type WritableComputedRef } from "vue";
import type { JsonObject } from "../../utils/json";
import type { MockupEntityState, MockupState } from "../../utils/mockup";
import {
  entitiesRows,
  entitiesSpec,
  entitiesTables,
  type ExplorerTable,
  type ExplorerView,
} from "../../utils/mockupSchema";
import { useMockupConnectionTables } from "./useMockupConnectionTables";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** Where the explorer reads its schema: the spec's entities, or the database the spec connects to. */
export type MockupDatabaseSource = "spec" | "connection";

interface DatabaseOptions {
  /** The mockup's name, which names the endpoint that introspects its connection. */
  name: string;
  /** The state on screen: the previewed version's, else the current one's. */
  shown: Readonly<Ref<MockupState | undefined>>;
  /** The current state, whose connection is the one the backend introspects. */
  current: Readonly<Ref<MockupState | undefined>>;
  /** Opens the page `id` of the mockup. */
  openPage: (id: string) => void;
  authFetch: AuthFetch;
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
  /** The view on screen, which the explorer's Diagram/Data switch moves. */
  view: Ref<ExplorerView>;
  /** Whether the spec has entities, whose JSON the explorer can show. */
  hasJson: Readonly<Ref<boolean>>;
  /** Whether the entities' JSON is on screen in place of the explorer: never while the spec has none. */
  isJsonShown: WritableComputedRef<boolean>;
  /** The table the explorer has open, by name. */
  table: Ref<string | undefined>;
  /** The tables of the source on screen: none while a connected database is read or when its read failed. */
  tables: Readonly<Ref<ExplorerTable[]>>;
  /** The rows of each table of the spec's entities, by table name; undefined for a connected database, whose rows a mockup does not show. */
  rows: Readonly<Ref<Record<string, JsonObject[]> | undefined>>;
  /** Whether the connected database's tables are being read. */
  isLoading: Readonly<Ref<boolean>>;
  /** Whether the read of the connected database's tables failed. */
  hasFailed: Readonly<Ref<boolean>>;
  /** Reads the connected database's tables again. */
  retry: () => Promise<void>;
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
 * The state of the DB explorer: whether it is open, the source, the view,
 * the JSON and the table it is on. The source defaults to the introspected
 * database when the spec has a connection, else to the spec's entities, and a
 * source or the JSON the state on screen no longer offers falls back to the
 * default, so a past version without entities never leaves the explorer on a
 * dead choice. The connected database's tables are read from
 * `GET /api/mockup/<name>/database`, which introspects the current spec's
 * connection, so a past version on screen offers that source only while it
 * names the same connection.
 */
export function useMockupDatabase(options: DatabaseOptions): MockupDatabase {
  const entities = computed(() => options.shown.value?.entities ?? []);
  const connection = computed(() => {
    const shownConnection = options.shown.value?.connection;
    return shownConnection === options.current.value?.connection
      ? shownConnection
      : undefined;
  });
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

  const view = ref<ExplorerView>("diagram");
  const isJsonPicked = ref(false);
  const isJsonShown = computed({
    get: () => isJsonPicked.value && hasEntities.value,
    set: (next: boolean) => {
      isJsonPicked.value = next;
    },
  });

  const connectionTables = useMockupConnectionTables({
    name: options.name,
    authFetch: options.authFetch,
    reading: computed(() =>
      isOpen.value && source.value === "connection"
        ? connection.value
        : undefined,
    ),
  });

  const isSpec = computed(() => source.value === "spec");
  const tables = computed(() =>
    isSpec.value
      ? entitiesTables(entities.value)
      : (connectionTables.tables.value ?? []),
  );
  const rows = computed(() =>
    isSpec.value ? entitiesRows(entities.value) : undefined,
  );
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
    isSpec.value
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
    view,
    hasJson: hasEntities,
    isJsonShown,
    table,
    tables,
    rows,
    isLoading: connectionTables.isLoading,
    hasFailed: connectionTables.hasFailed,
    retry: connectionTables.retry,
    json: computed(() => JSON.stringify(entitiesSpec(entities.value), null, 2)),
    entity,
    usedBy,
    openPage: (id) => {
      close();
      options.openPage(id);
    },
  };
}
