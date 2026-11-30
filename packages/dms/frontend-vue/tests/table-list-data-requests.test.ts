// @vitest-environment jsdom
/**
 * The requests behind a table view's list and counters, through the
 * runtime's real async data: a query rebuilt equal by value reads nothing
 * again, one that changes reads again, and each request carries the run's
 * abort signal, so a run replaced or dropped cancels its request.
 *
 * @packageDocumentation
 */
import { surfaceRejection } from "./surface-rejection";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  shallowRef,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchClient } from "./fixtures/fetchClient";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import { defined } from "./helpers/defined";

const engine = await import("#dms/frontend-module");
vi.stubGlobal("computed", computed);
vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
vi.stubGlobal("useDmsState", engine.useDmsState);

const { useTableRows } =
  await import("../layers/dms-ui/app/entries/composables/table-view/useTableRows");
const { useTableCountsData, useTableListData } =
  await import("../layers/dms-ui/app/entries/composables/table-view/useTableListData");

const LOCATION = "/api/orders";
const COLUMNS = [tableViewColumn("total")];

interface Call {
  url: string;
  query?: Parameters<ReturnType<typeof useTableRows>["list"]>[0];
  signal?: AbortSignal;
}

const calls: Call[] = [];
const api = fetchClient(
  async (url: string, options: Omit<Call, "url"> = {}) => {
    calls.push({ url, ...options });
    return url.endsWith("/count/batch")
      ? { all: 1 }
      : { results: [], total: 0, offset: 0, limit: 10 };
  },
);

const unmounts: Array<() => void> = [];

/** A route answering only when `answer` is called. */
function pendingApi() {
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const held = fetchClient(
    async (url: string, options: Omit<Call, "url"> = {}) => {
      calls.push({ url, ...options });
      await answered;
      return { results: [{ total: 1 }], total: 1 };
    },
  );
  return { held, answer };
}

beforeEach(() => {
  calls.length = 0;
});

afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount());
});

async function settle() {
  await nextTick();
  await new Promise((done) => setTimeout(done, 0));
  await nextTick();
}

/**
 * A table whose queries `rebuild` replaces with equal copies, and whose
 * list query `setLimit` changes.
 */
async function mountTable() {
  const query = shallowRef({ limit: 10 });
  const archive = shallowRef({});
  const counts = shallowRef([{ id: "all", query: {} }]);
  const rebuild = () => {
    query.value = { ...query.value };
    archive.value = {};
    counts.value = [{ id: "all", query: {} }];
  };
  const setLimit = (limit: number) => {
    query.value = { limit };
  };
  const Table = defineComponent({
    setup() {
      const rows = useTableRows({ api, location: LOCATION, columns: COLUMNS });
      const keys = { componentId: "orders", pageId: "sales", rows };
      const archiveQuery = computed(() => archive.value);
      surfaceRejection(
        useTableListData({
          ...keys,
          query: computed(() => query.value),
          archiveQuery,
          isSelfManaged: computed(() => false),
        }),
      );
      surfaceRejection(
        useTableCountsData({
          ...keys,
          queries: computed(() => counts.value),
          archiveQuery,
        }),
      );
      return () => h("i");
    },
  });
  const app = createApp(Table);
  engine.provideDmsFrontendRuntime(
    app,
    engine.createDmsFrontendRuntime(undefined, {}),
  );
  app.mount(document.createElement("div"));
  unmounts.push(() => app.unmount());
  await settle();
  return { rebuild, setLimit };
}

describe("a table view's list and counters", () => {
  it("read nothing again for a query rebuilt equal", async () => {
    const { rebuild } = await mountTable();
    expect(calls.map(({ url }) => url).sort()).toEqual([
      `${LOCATION}/count/batch`,
      `${LOCATION}/list`,
    ]);
    calls.length = 0;

    rebuild();
    await settle();

    expect(calls).toEqual([]);
  });

  it("read the list again for a query that changes", async () => {
    const { setLimit } = await mountTable();
    calls.length = 0;

    setLimit(20);
    await settle();

    expect(calls.map(({ url, query }) => [url, query?.limit])).toEqual([
      [`${LOCATION}/list`, 20],
    ]);
  });

  it("send each request with its run's abort signal", async () => {
    await mountTable();

    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("a source table's requests", () => {
  const source = {
    fetchUrl: "/api/report",
    capabilities: {
      filter: false,
      search: false,
      sort: false,
      paginate: false,
    },
  };

  const filterable = {
    ...source,
    capabilities: { ...source.capabilities, filter: true },
  };

  it("ask the route once when the list and a counter ask the same", async () => {
    const Table = defineComponent({
      setup() {
        const rows = useTableRows({
          api,
          location: LOCATION,
          columns: COLUMNS,
          source: filterable,
        });
        const keys = { componentId: "report", pageId: "stats", rows };
        const archiveQuery = computed(() => ({}));
        surfaceRejection(
          useTableListData({
            ...keys,
            query: computed(() => ({ limit: 10, offset: 0 })),
            archiveQuery,
            isSelfManaged: computed(() => false),
          }),
        );
        surfaceRejection(
          useTableCountsData({
            ...keys,
            queries: computed(() => [
              { id: "all", query: {} },
              { id: "open", query: { filter_status: "is:open" } },
            ]),
            archiveQuery,
          }),
        );
        return () => h("i");
      },
    });
    const app = createApp(Table);
    engine.provideDmsFrontendRuntime(
      app,
      engine.createDmsFrontendRuntime(undefined, {}),
    );
    app.mount(document.createElement("div"));
    unmounts.push(() => app.unmount());
    await settle();

    expect(
      calls
        .map(({ url, query }) => [url, query?.filter_status])
        .sort((left, right) => String(left).localeCompare(String(right))),
    ).toEqual([
      ["/api/report", undefined],
      ["/api/report", "is:open"],
    ]);
  });

  it("keep a shared request while a caller still waits on it", async () => {
    const { held, answer } = pendingApi();
    const rows = useTableRows({
      api: held,
      location: LOCATION,
      columns: COLUMNS,
      source,
    });
    const listing = new AbortController();
    const counting = new AbortController();
    const list = rows.list({}, listing.signal);
    const counts = rows.countBatch([{ id: "all", query: {} }], counting.signal);
    listing.abort();
    answer();

    await expect(list).rejects.toBeDefined();
    await expect(counts).resolves.toEqual({ all: 1 });
    expect(calls).toHaveLength(1);
    expect(defined(calls[0]).signal?.aborted).toBe(false);
  });

  it("cancel the request once every caller gave up", async () => {
    const { held } = pendingApi();
    const rows = useTableRows({
      api: held,
      location: LOCATION,
      columns: COLUMNS,
      source,
    });
    const listing = new AbortController();
    const counting = new AbortController();
    const list = rows.list({}, listing.signal);
    const counts = rows.countBatch([{ id: "all", query: {} }], counting.signal);
    listing.abort();
    expect(defined(calls[0]).signal?.aborted).toBe(false);
    counting.abort();

    await expect(list).rejects.toBeDefined();
    await expect(counts).rejects.toBeDefined();
    expect(calls).toHaveLength(1);
    expect(defined(calls[0]).signal?.aborted).toBe(true);
  });
});
