import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { HTTP_NOT_FOUND } from "#dms-core/app/utils/http-status";
import { detach } from "../composables/detach";
import { fetchStatus } from "../utils/fetchStatus";
import type { MockupPromptDatabase } from "./createPrompt";
import { connectionScreens, type ProposedScreen } from "./database/analysis";
import {
  createDatabaseApi,
  failureMessage,
  isNotFound,
  type DatabaseApi,
  type DatabaseFetch,
} from "./database/api";
import {
  useDatabaseConnect,
  type DatabaseConnect,
} from "./database/connectFlow";
import type {
  ConnectionAccess,
  DatabaseConnection,
  MappingProposal,
  ProposedResource,
} from "./database/types";

/** The `source` of a form that draws the mockup over no database. */
export const NO_DATABASE = "none";
/** The `source` of a form that connects a new database for the mockup. */
export const NEW_DATABASE = "new";
const EXISTING_PREFIX = "existing:";

/**
 * What the section read of the chosen database's tables: their names, fields
 * and links, never a row. `none` for no database, or a new one whose analysis
 * has not ended.
 */
export type DatabaseTables =
  | { kind: "none" }
  | { kind: "reading" }
  | { kind: "read"; screens: readonly ProposedScreen[] }
  | { kind: "failed" };

/**
 * Why the builder's connections list did not answer: `missing` when its
 * routes are not there (dms-assistant is not installed), `failed` when they
 * are and the request failed, with the module's own words when it gave any.
 */
export type BuilderUnavailable =
  | { kind: "missing" }
  | { kind: "failed"; reason?: string };

/** What `useMockupCreateDatabase` offers the Database section of the create form. */
export interface MockupDatabaseSection {
  /** The section is offered: development, and the builder answered its connections. */
  isShown: Readonly<Ref<boolean>>;
  /** Why the builder did not answer its connections, in development; undefined until it failed. */
  unavailable: Readonly<Ref<BuilderUnavailable | undefined>>;
  /** The project's connections that answer, to draw the mockup over. */
  connections: Readonly<Ref<readonly DatabaseConnection[]>>;
  /** {@link NO_DATABASE}, {@link NEW_DATABASE}, or a connection of the project as `existing:<id>`. */
  source: Ref<string>;
  /** The access the mockup is drawn with over an existing connection, whose own access it leaves as it is. */
  access: Ref<ConnectionAccess>;
  connect: DatabaseConnect;
  /** The tables of the chosen database, to tick. */
  tables: Readonly<Ref<DatabaseTables>>;
  /** The relations ticked as the tables the mockup is drawn from. */
  ticked: Ref<readonly string[]>;
  /** What the create request and the prompt carry; `undefined` for no database, or while a new one is not ready. */
  choice: Readonly<Ref<MockupPromptDatabase | undefined>>;
  /** A new database was chosen and is not ready: Create waits for it. */
  isPending: Readonly<Ref<boolean>>;
}

/** The `source` that picks the project's connection `id`. */
export function existingSource(id: string): string {
  return `${EXISTING_PREFIX}${id}`;
}

/** What `read` answers, or undefined when it failed with a 404: the builder has no such connection or analysis. */
async function unlessNotFound<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

/** The relations the connection's tables modules map, read from their code and the catalog. */
async function mappedBy(
  api: DatabaseApi,
  connection: string,
): Promise<ProposedResource[]> {
  const answer = await unlessNotFound(api.wiring(connection));
  if (!answer) return [];
  const { modules, unrecorded } = answer.wiring;
  const results = await Promise.all(
    (modules.length > 0 ? modules : unrecorded).map(({ id }) =>
      api.mapping(connection, id),
    ),
  );
  return results.flatMap((result) => {
    if (!result.ok) throw new Error(result.error.code);
    return result.data.map(({ resource }) => resource);
  });
}

/** The proposal of the connection's latest analysis, when one ended. */
async function latestProposal(
  api: DatabaseApi,
  connection: string,
): Promise<MappingProposal | undefined> {
  const result = await unlessNotFound(api.latestAnalysis(connection));
  return result?.ok && result.data.status === "done"
    ? result.data.proposal
    : undefined;
}

/**
 * The tables of a connection the project has already, from what its modules
 * map and what its latest analysis proposed. It starts no analysis.
 */
async function readConnectionTables(
  api: DatabaseApi,
  connection: string,
): Promise<ProposedScreen[]> {
  const [mapped, proposal] = await Promise.all([
    mappedBy(api, connection),
    latestProposal(api, connection),
  ]);
  return connectionScreens(mapped, proposal);
}

/**
 * The state of the Database section of the create form: the project's
 * connections to draw the mockup over, with their tables read and all ticked,
 * or a new database to connect, with the screens the analysis proposes and the
 * user ticks. Outside development, it sends no request at all and shows
 * nothing. A builder that does not answer the connections list hides the
 * section and says why: its routes are missing (a 404), or the request failed.
 */
export function useMockupCreateDatabase(
  fetch: DatabaseFetch,
): MockupDatabaseSection {
  const api = createDatabaseApi(fetch);
  const connect = useDatabaseConnect(api);
  const isShown = ref(false);
  const unavailable = shallowRef<BuilderUnavailable>();
  const connections = shallowRef<readonly DatabaseConnection[]>([]);
  const source = ref(NO_DATABASE);
  const access = ref<ConnectionAccess>("read");
  const ticked = ref<readonly string[]>([]);
  const existing = shallowRef<DatabaseTables>({ kind: "none" });
  let isDisposed = false;

  async function load(): Promise<void> {
    try {
      const answered = await api.connections();
      if (isDisposed) return;
      connections.value = answered.filter(({ error }) => error === undefined);
      isShown.value = true;
    } catch (error) {
      if (isDisposed) return;
      const reason = failureMessage(error);
      unavailable.value =
        fetchStatus(error) === HTTP_NOT_FOUND && !isNotFound(error)
          ? { kind: "missing" }
          : { kind: "failed", ...(reason && { reason }) };
    }
  }

  if (import.meta.env.DEV) detach(load());
  async function readExisting(chosen: string, connection: string) {
    existing.value = { kind: "reading" };
    let read: DatabaseTables;
    try {
      read = {
        kind: "read",
        screens: await readConnectionTables(api, connection),
      };
    } catch {
      read = { kind: "failed" };
    }
    if (isDisposed || source.value !== chosen) return;
    existing.value = read;
    if (read.kind === "read") {
      ticked.value = read.screens.map((screen) => screen.relation);
    }
  }

  watch(source, (next, previous) => {
    if (previous === NEW_DATABASE && next !== NEW_DATABASE) connect.reset();
    existing.value = { kind: "none" };
    ticked.value = [];
    if (next.startsWith(EXISTING_PREFIX)) {
      detach(readExisting(next, next.slice(EXISTING_PREFIX.length)));
    }
  });
  watch(connect.phase, (phase) => {
    if (phase.kind === "analysed") {
      ticked.value = phase.screens
        .filter((screen) => screen.ticked)
        .map((screen) => screen.relation);
    }
  });
  onScopeDispose(() => {
    isDisposed = true;
  });

  const tables = computed((): DatabaseTables => {
    if (source.value !== NEW_DATABASE) return existing.value;
    const { phase } = connect;
    return phase.value.kind === "analysed"
      ? { kind: "read", screens: phase.value.screens }
      : { kind: "none" };
  });
  const tickedRelations = computed(() => {
    const current = tables.value;
    return current.kind === "read"
      ? current.screens
          .map((screen) => screen.relation)
          .filter((relation) => ticked.value.includes(relation))
      : [];
  });

  const choice = computed((): MockupPromptDatabase | undefined => {
    const current = source.value;
    if (current.startsWith(EXISTING_PREFIX)) {
      const connection = current.slice(EXISTING_PREFIX.length);
      return {
        connection,
        access: access.value,
        screens: tickedRelations.value,
      };
    }
    const { phase } = connect;
    if (current !== NEW_DATABASE || phase.value.kind !== "analysed") {
      return undefined;
    }
    const { connection, access: chosen } = phase.value;
    return { connection, access: chosen, screens: tickedRelations.value };
  });

  return {
    isShown,
    unavailable,
    connections,
    source,
    access,
    connect,
    tables,
    ticked,
    choice,
    isPending: computed(
      () =>
        source.value === NEW_DATABASE &&
        connect.phase.value.kind !== "analysed",
    ),
  };
}
