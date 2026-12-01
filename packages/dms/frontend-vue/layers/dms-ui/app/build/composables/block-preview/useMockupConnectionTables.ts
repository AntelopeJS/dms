import { ref, shallowRef, watch, type Ref } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { mockupEndpoint } from "../../utils/mockup";
import {
  parseExplorerTables,
  type ExplorerTable,
} from "../../utils/mockupSchema";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface ConnectionTablesOptions {
  /** The mockup's name, which names the endpoint that introspects its connection. */
  name: string;
  authFetch: AuthFetch;
  /** The connection the explorer is showing the tables of: undefined while it shows none, which a connection that changes reads again. */
  reading: Readonly<Ref<string | undefined>>;
}

/** The tables of a spec's connection, as the viewer reads them. */
export interface ConnectionTables {
  /** The tables read, or undefined while they are being read or when the read failed. */
  tables: Readonly<Ref<ExplorerTable[] | undefined>>;
  isLoading: Readonly<Ref<boolean>>;
  hasFailed: Readonly<Ref<boolean>>;
  /** Reads the tables again. */
  retry: () => Promise<void>;
}

/**
 * Reads `GET /api/mockup/<name>/database` when {@link ConnectionTablesOptions.reading}
 * gains a connection it holds no tables of, and keeps them while the
 * connection stays the same, so closing and reopening the explorer reads
 * nothing again. When the connection goes, a read in flight is dropped and
 * neither loading nor a failure is left on screen. An answer that is not
 * `{ tables }` of well-formed tables is a failure, and the answer of a read a
 * newer one replaced is ignored, so the last read wins whatever order the
 * answers come in.
 */
export function useMockupConnectionTables(
  options: ConnectionTablesOptions,
): ConnectionTables {
  const tables = shallowRef<ExplorerTable[]>();
  const isLoading = ref(false);
  const hasFailed = ref(false);
  let readFor: string | undefined;
  let reads = 0;

  async function read(): Promise<void> {
    const connection = options.reading.value;
    if (connection === undefined) return;
    const current = ++reads;
    isLoading.value = true;
    hasFailed.value = false;
    if (connection !== readFor) tables.value = undefined;
    const parsed = await options
      .authFetch<JsonValue>(mockupEndpoint(options.name, "/database"))
      .then(parseExplorerTables, () => undefined);
    if (current !== reads) return;
    isLoading.value = false;
    tables.value = parsed;
    readFor = parsed === undefined ? undefined : connection;
    hasFailed.value = parsed === undefined;
  }

  watch(
    options.reading,
    async (connection) => {
      if (connection === undefined) {
        reads += 1;
        isLoading.value = false;
        hasFailed.value = false;
        return;
      }
      if (connection !== readFor) await read();
    },
    { immediate: true },
  );

  return { tables, isLoading, hasFailed, retry: read };
}
