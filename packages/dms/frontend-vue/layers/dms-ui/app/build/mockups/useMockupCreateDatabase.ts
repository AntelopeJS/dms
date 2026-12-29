import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { detach } from "../composables/detach";
import { createDatabaseApi, type DatabaseFetch } from "./database/api";
import {
  useDatabaseConnect,
  type ConnectOptions,
  type DatabaseConnect,
} from "./database/connectFlow";
import type { ConnectionAccess, DatabaseConnection } from "./database/types";
import type { MockupDatabaseChoice } from "./submitMockup";

/** The `source` of a form that draws the mockup over no database. */
export const NO_DATABASE = "none";
/** The `source` of a form that connects a new database for the mockup. */
export const NEW_DATABASE = "new";
const EXISTING_PREFIX = "existing:";

/** What `useMockupCreateDatabase` offers the Database section of the create form. */
export interface MockupDatabaseSection {
  /** The section is offered: development, and the builder answered its connections. */
  isShown: Readonly<Ref<boolean>>;
  /** A new database may be connected: only in development. */
  canConnectNew: boolean;
  /** The project's connections that answer, to draw the mockup over. */
  connections: Readonly<Ref<readonly DatabaseConnection[]>>;
  /** {@link NO_DATABASE}, {@link NEW_DATABASE}, or a connection of the project as `existing:<id>`. */
  source: Ref<string>;
  /** The access the mockup is drawn with over an existing connection, whose own access it leaves as it is. */
  access: Ref<ConnectionAccess>;
  connect: DatabaseConnect;
  /** The relations ticked as screens of a connection made for the mockup. */
  ticked: Ref<readonly string[]>;
  /** What the create request and the prompt carry; `undefined` for no database, or while a new one is not ready. */
  choice: Readonly<Ref<MockupDatabaseChoice | undefined>>;
  /** A new database was chosen and is not ready: Create waits for it. */
  isPending: Readonly<Ref<boolean>>;
}

/** The `source` that picks the project's connection `id`. */
export function existingSource(id: string): string {
  return `${EXISTING_PREFIX}${id}`;
}

/**
 * The state of the Database section of the create form: the project's
 * connections to draw the mockup over, or a new database to connect, with the
 * screens the analysis proposes and the user ticks. While `isEnabled` is
 * false, or outside development, it sends no request at all and shows
 * nothing. A builder that does not answer the connections list (it is not
 * installed, or its routes are off) hides the section. Closing the form
 * (`isEnabled` going false) forgets what was chosen.
 */
export function useMockupCreateDatabase(options: {
  isEnabled: () => boolean;
  fetch: DatabaseFetch;
  /** Whether this is a development build; a test sets it. */
  isDevelopment?: boolean;
  connect?: ConnectOptions;
}): MockupDatabaseSection {
  const { isEnabled, fetch, isDevelopment = import.meta.env.DEV } = options;
  const api = createDatabaseApi(fetch);
  const connect = useDatabaseConnect(api, options.connect);
  const isShown = ref(false);
  const connections = shallowRef<readonly DatabaseConnection[]>([]);
  const source = ref(NO_DATABASE);
  const access = ref<ConnectionAccess>("read");
  const ticked = ref<readonly string[]>([]);
  let loads = 0;

  async function load(): Promise<void> {
    loads += 1;
    const current = loads;
    try {
      const answered = await api.connections();
      if (current !== loads) return;
      connections.value = answered.filter(({ error }) => error === undefined);
      isShown.value = true;
    } catch {
      if (current !== loads) return;
      connections.value = [];
      isShown.value = false;
    }
  }

  function forget(): void {
    loads += 1;
    isShown.value = false;
    connections.value = [];
    source.value = NO_DATABASE;
    access.value = "read";
    ticked.value = [];
    connect.reset();
  }

  watch(
    isEnabled,
    (isOpen) => {
      if (!isDevelopment) return;
      if (isOpen) detach(load());
      else forget();
    },
    { immediate: true },
  );
  watch(source, (next, previous) => {
    if (previous === NEW_DATABASE && next !== NEW_DATABASE) connect.reset();
  });
  watch(connect.phase, (phase) => {
    if (phase.kind === "analysed") {
      ticked.value = phase.screens
        .filter((screen) => screen.ticked)
        .map((screen) => screen.relation);
    }
  });
  onScopeDispose(() => {
    loads += 1;
  });

  const choice = computed((): MockupDatabaseChoice | undefined => {
    const current = source.value;
    if (current.startsWith(EXISTING_PREFIX)) {
      const connection = current.slice(EXISTING_PREFIX.length);
      return { connection, access: access.value, screens: [] };
    }
    const { phase } = connect;
    if (current !== NEW_DATABASE || phase.value.kind !== "analysed") {
      return undefined;
    }
    const { connection, access: chosen, screens } = phase.value;
    return {
      connection,
      access: chosen,
      screens: screens
        .map((screen) => screen.relation)
        .filter((relation) => ticked.value.includes(relation)),
    };
  });

  return {
    isShown,
    canConnectNew: isDevelopment,
    connections,
    source,
    access,
    connect,
    ticked,
    choice,
    isPending: computed(
      () =>
        source.value === NEW_DATABASE &&
        connect.phase.value.kind !== "analysed",
    ),
  };
}
