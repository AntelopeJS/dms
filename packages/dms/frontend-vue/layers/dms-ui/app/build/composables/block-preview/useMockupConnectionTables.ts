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
 * Reads `GET /api/mockup/<name>/database` each time {@link ConnectionTablesOptions.reading}
 * gains a connection, and drops what it read when the connection goes. An
 * answer that is not `{ tables }` of well-formed tables is a failure, and the
 * answer of a read a newer one replaced is ignored, so the last read wins
 * whatever order the answers come in.
 */
export function useMockupConnectionTables(
  options: ConnectionTablesOptions,
): ConnectionTables {
  const tables = shallowRef<ExplorerTable[]>();
  const isLoading = ref(false);
  const hasFailed = ref(false);
  let reads = 0;

  async function read(): Promise<void> {
    const current = ++reads;
    isLoading.value = true;
    hasFailed.value = false;
    tables.value = undefined;
    const parsed = await options
      .authFetch<JsonValue>(mockupEndpoint(options.name, "/database"))
      .then(parseExplorerTables, () => undefined);
    if (current !== reads) return;
    isLoading.value = false;
    tables.value = parsed;
    hasFailed.value = parsed === undefined;
  }

  watch(
    options.reading,
    async (connection) => {
      if (connection !== undefined) {
        await read();
        return;
      }
      reads += 1;
      isLoading.value = false;
    },
    { immediate: true },
  );

  return { tables, isLoading, hasFailed, retry: read };
}
