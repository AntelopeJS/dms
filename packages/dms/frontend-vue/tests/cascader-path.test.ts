// @vitest-environment jsdom
/**
 * A cascader cell names its value by its path ("Electronics / Audio"), read
 * by `?ids=` for the picked rows the list did not join and the ancestors,
 * whatever the size of the tree; a picked row the route does not answer reads
 * "Not found", its id on hover.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vue from "vue";
import {
  createApp,
  getCurrentInstance,
  h,
  nextTick,
  ref,
  Suspense,
  type App,
} from "vue";
import CascaderPath from "../layers/dms-ui/app/components/table-view/CascaderPath.vue";
import { engine, serverRender } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

const SEARCH_URL = "/api/categories/select";
const KEY_MAPPING = { label: "name", value: "_id", parent: "parent" };
const MAX_IDS_IN_A_URL = 100;

interface CategoryRow {
  _id: string;
  name: string;
  parent?: string;
}

const SHELVES = Array.from({ length: 130 }, (_, index) => `shelf-${index}`);

const ROWS = new Map<string, CategoryRow>([
  ["electronics", { _id: "electronics", name: "Electronics" }],
  ["audio", { _id: "audio", name: "Audio", parent: "electronics" }],
  ["speakers", { _id: "speakers", name: "Speakers", parent: "audio" }],
  ...SHELVES.map((id) => [id, { _id: id, name: id }] as const),
]);

function rowOf(id: string): CategoryRow {
  const row = ROWS.get(id);
  if (!row) throw new Error(`The fixture holds no category ${id}`);
  return row;
}

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal("computed", vue.computed);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal(
    "useDmsApp",
    () => defined(getCurrentInstance()).appContext.app,
  );
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

type CellValue = InstanceType<typeof CascaderPath>["$props"]["value"];

interface SelectRequest {
  params: { ids: Array<CategoryRow["_id"]> };
}

/** What the `select` route answers, at most `pageCap` rows of it. */
function answerOf(request: SelectRequest, pageCap = MAX_IDS_IN_A_URL) {
  const { ids } = request.params;
  if (ids.includes("refused")) throw new Error("403");
  if (ids.length > MAX_IDS_IN_A_URL) throw new Error("431");
  const found = ids.flatMap((id) => ROWS.get(id) ?? []);
  return { results: found.slice(0, pageCap), total: found.length };
}

function cellsOf(values: CellValue[]) {
  return h(Suspense, null, {
    default: () =>
      h(
        "div",
        values.map((value) =>
          h(CascaderPath, {
            value,
            searchUrl: SEARCH_URL,
            keyMapping: KEY_MAPPING,
          }),
        ),
      ),
  });
}

async function mountCells(values: CellValue[], pageCap?: number) {
  const reads: unknown[] = [];
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: vi.fn(async (url: string, options: SelectRequest) => {
      reads.push({ url, params: options.params });
      return answerOf(options, pageCap);
    }),
  }));
  vi.stubGlobal(
    "useDmsAsyncData",
    async <T>(
      _key: Parameters<typeof engine.useDmsAsyncData>[0],
      read: () => Promise<T>,
    ) => {
      const data = ref<unknown>();
      read()
        .then((result) => (data.value = result))
        .catch((failure: unknown) => {
          throw failure;
        });
      return { data };
    },
  );
  app = createApp({ render: () => cellsOf(values) });
  app.component("UBadge", (props: { label: string; title: string }) =>
    h("span", { "data-badge": "", title: props.title }, props.label),
  );
  const host = document.createElement("div");
  app.mount(host);
  for (let tick = 0; tick < 6; tick++) {
    await new Promise((resolve) => setTimeout(resolve));
    await nextTick();
  }
  return { host, reads };
}

const mountCell = (value: CellValue) => mountCells([value]);

const pathsOf = (host: HTMLElement) =>
  [...host.querySelectorAll("[title]")].map((cell) => cell.textContent?.trim());

describe("a cascader cell", () => {
  it("reads a plain id and its ancestors by ids, not a page of the route", async () => {
    const { host, reads } = await mountCell("speakers");
    expect(host.textContent?.trim()).toBe("Electronics / Audio / Speakers");
    expect(reads).toEqual([
      {
        url: SEARCH_URL,
        params: { ids: ["speakers"], idKey: "_id", limit: 1 },
      },
      { url: SEARCH_URL, params: { ids: ["audio"], idKey: "_id", limit: 1 } },
      {
        url: SEARCH_URL,
        params: { ids: ["electronics"], idKey: "_id", limit: 1 },
      },
    ]);
  });

  it("reads only the ancestors of a row the list joined, and nothing for a root", async () => {
    const joined = await mountCell(rowOf("speakers"));
    expect(joined.host.textContent?.trim()).toBe(
      "Electronics / Audio / Speakers",
    );
    expect(joined.reads).toEqual([
      { url: SEARCH_URL, params: { ids: ["audio"], idKey: "_id", limit: 1 } },
      {
        url: SEARCH_URL,
        params: { ids: ["electronics"], idKey: "_id", limit: 1 },
      },
    ]);
    app?.unmount();
    const root = await mountCell(rowOf("electronics"));
    expect(root.host.textContent?.trim()).toBe("Electronics");
    expect(root.reads).toEqual([]);
  });

  it("reads a row the route does not answer as not found, its id on hover", async () => {
    const { host } = await mountCell("gone");
    const cell = defined(host.querySelector("[title]"));
    expect(cell.textContent?.trim()).toBe("dms.form.relation.not_found");
    expect(cell.getAttribute("title")).toBe("gone");
  });

  it("names each pick of a multiple value by its own label, its path on hover", async () => {
    const { host } = await mountCell(["speakers", "gone"]);
    const badges = [...host.querySelectorAll("[data-badge]")].map((badge) => [
      badge.textContent,
      badge.getAttribute("title"),
    ]);
    expect(badges).toEqual([
      ["Speakers", "Electronics / Audio / Speakers"],
      ["dms.form.relation.not_found", "gone"],
    ]);
  });
});

describe("the cascader cells of a table", () => {
  it("read each level of the tree in one request (fails when each cell sends its own)", async () => {
    const { host, reads } = await mountCells([
      "speakers",
      rowOf("audio"),
      "gone",
    ]);
    expect(pathsOf(host)).toEqual([
      "Electronics / Audio / Speakers",
      "Electronics / Audio",
      "dms.form.relation.not_found",
    ]);
    expect(reads).toEqual([
      {
        url: SEARCH_URL,
        params: {
          ids: ["speakers", "electronics", "gone"],
          idKey: "_id",
          limit: 3,
        },
      },
      { url: SEARCH_URL, params: { ids: ["audio"], idKey: "_id", limit: 1 } },
      {
        url: SEARCH_URL,
        params: { ids: ["electronics"], idKey: "_id", limit: 1 },
      },
    ]);
  });

  it("are all named when the route answers fewer rows than asked (fails when a cut answer passes for a whole one, or when one URL carries every id)", async () => {
    const { host } = await mountCells(SHELVES, 40);
    expect(pathsOf(host)).toEqual(SHELVES);
  });

  it("read not found when their request fails, asked once (fails when a failed answer passes for a cut one)", async () => {
    const { host, reads } = await mountCells(["refused", "audio"]);
    expect(pathsOf(host)).toEqual([
      "dms.form.relation.not_found",
      "dms.form.relation.not_found",
    ]);
    expect(reads).toHaveLength(1);
  });

  it("read with the session of their own server render (fails when two renders at once share a read)", async () => {
    vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
    const asked: string[] = [];
    vi.stubGlobal("useAuthFetch", () => {
      const { session } =
        defined(getCurrentInstance()).appContext.config.globalProperties;
      return {
        $authFetch: async (_url: string, request: SelectRequest) => {
          asked.push(`${session}: ${request.params.ids.join()}`);
          return answerOf(request);
        },
      };
    });
    const renderAs = (session: string, value: CellValue) =>
      serverRender({ render: () => cellsOf([value]) }, (server) => {
        server.config.globalProperties.session = session;
      });
    await Promise.all([
      renderAs("alice", "audio"),
      renderAs("bob", "speakers"),
    ]);
    expect(asked).toEqual([
      "alice: audio",
      "bob: speakers",
      "alice: electronics",
      "bob: audio",
      "bob: electronics",
    ]);
  });
});
