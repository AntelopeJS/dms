// @vitest-environment jsdom
import type { CommandPaletteItem } from "@nuxt/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
  type App,
} from "vue";
import {
  useMockupSearch,
  type MockupSearch,
  type MockupSearchWorkbench,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSearch";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import type { MockupMode } from "../layers/dms-ui/app/entries/utils/mockupModes";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { defined } from "./helpers/defined";
import { KPI_MOLECULE_BLOCK_TYPE as KPI } from "./helpers/mockup-block-fixtures";

const SPEC: MockupSpecDocument = {
  pages: [
    {
      id: "dashboard",
      title: "Dashboard",
      tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    },
    {
      id: "orders",
      title: "Orders",
      tree: [
        { type: "KpiCard", options: { title: "Waiting" } },
        { type: "KpiCard", options: { title: "Late" } },
        { type: "Composition", options: { uses: "loyalty-banner" } },
      ],
    },
  ],
};

const NOTE: MockupAnnotation = {
  id: "n-1",
  anchor: { page: "orders" },
  offset: { x: 0.5, y: 0.5 },
  page: "orders",
  text: "Move the totals above the fold",
  status: "open",
  createdAt: "2026-12-01T00:00:00Z",
};

/** A workbench of refs that behaves as the real one where the search reads it: opening a page drops the selection made on another. */
function fakeWorkbench(name = "demo") {
  const pageId = ref<string>();
  const selection = ref<string>();
  const mode = ref<MockupMode>("design");
  const isOpen = ref(true);
  const table = ref<string>();
  const selected = ref<{ card: string; composition?: string }>();
  const focusNode = ref<string>("buttons");
  const openId = ref<string>();
  const spec = shallowRef<MockupSpecDocument | undefined>(SPEC);
  const pages = ref<MockupSearchWorkbench["pages"]["value"][number][]>(
    SPEC.pages.map(({ id, title }) => ({ id, title, paths: {} })),
  );
  const space = ref<string>();
  const openPage = (id: string) => {
    if (pageId.value !== id) selection.value = undefined;
    pageId.value = id;
  };
  const workbench: MockupSearchWorkbench = {
    name,
    $authFetch: () =>
      Promise.resolve({ compositions: [{ name: "loyalty-banner" }] }),
    spec,
    pages,
    space,
    catalog: { byType: shallowRef(new Map([[KPI.type, KPI]])) },
    session: { annotations: shallowRef([NOTE]) },
    mode,
    openPage,
    pageIndex: computed(() =>
      SPEC.pages.findIndex((page) => page.id === pageId.value),
    ),
    viewedPage: computed(() =>
      pageId.value === undefined ? undefined : { id: pageId.value },
    ),
    isOverview: computed(() => pageId.value === undefined),
    editing: { selection },
    database: {
      isOpen,
      toggle: () => {
        isOpen.value = !isOpen.value;
      },
      table,
      tables: shallowRef([
        {
          name: "orders",
          badges: [],
          columns: [{ name: "total", type: "price", role: "plain" as const }],
        },
      ]),
      openPage: (id) => {
        isOpen.value = false;
        openPage(id);
      },
    },
    components: {
      cards: shallowRef(buildCanvasCards([KPI], [])),
      select: (next) => {
        selected.value = next;
      },
      selected,
      focusNode,
    },
    pins: { openId },
  };
  return {
    workbench,
    state: {
      pageId,
      selection,
      mode,
      isOpen,
      table,
      selected,
      focusNode,
      openId,
      pages,
      space,
    },
  };
}

let app: App | undefined;

async function mountSearch(
  workbench: MockupSearchWorkbench,
): Promise<MockupSearch> {
  let search: MockupSearch | undefined;
  app = createApp(
    defineComponent({
      setup() {
        search = useMockupSearch(workbench);
        return () => h("div");
      },
    }),
  );
  app.mount(document.createElement("div"));
  const opened = defined(search);
  opened.open();
  await new Promise((resolve) => setTimeout(resolve));
  return opened;
}

function items(search: MockupSearch): CommandPaletteItem[] {
  return search.groups.value.flatMap(({ items: found }) => found ?? []);
}

function pick(search: MockupSearch, label: string, suffix?: string) {
  if (search.searchTerm.value === "") search.searchTerm.value = "any";
  const item = items(search).find(
    (candidate) =>
      candidate.label === label &&
      (suffix === undefined || candidate.suffix === suffix),
  );
  return () => defined(item).onSelect?.(new Event("select"));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("what a result of the mockup search does", () => {
  it("opens a page in the builder from the Design system tab and closes the database explorer (fails when the mode stays on Design or the explorer stays over the page)", async () => {
    const { workbench, state } = fakeWorkbench();
    const search = await mountSearch(workbench);
    pick(search, "Orders", "/orders")();
    expect(state.mode.value).toBe("pages");
    expect(state.pageId.value).toBe("orders");
    expect(state.isOpen.value).toBe(false);
  });

  it("opens a block's page with that block selected, the one of the result and not the first of the page (fails when only the page opens or the first block is selected)", async () => {
    const { workbench, state } = fakeWorkbench();
    const search = await mountSearch(workbench);
    pick(search, "Late", "Orders · KPI card")();
    await nextTick();
    expect(state.pageId.value).toBe("orders");
    expect(state.selection.value).toBe("/pages/1/tree/1");
  });

  it("opens the Design system with the component's card selected, taking Focus off the card it was on (fails when the card is not selected, or Focus keeps the old node over the canvas)", async () => {
    const { workbench, state } = fakeWorkbench();
    state.mode.value = "pages";
    const search = await mountSearch(workbench);
    pick(search, "KPI card", "dms.mockup.design_system.jump_kind_molecule")();
    expect(state.mode.value).toBe("design");
    expect(state.selected.value).toEqual({ card: "block:KpiCard" });
    expect(state.focusNode.value).toBeUndefined();
  });

  it("selects a named composition inside the compositions card (fails when the composition's name is taken for a card)", async () => {
    const { workbench, state } = fakeWorkbench();
    state.mode.value = "pages";
    const search = await mountSearch(workbench);
    search.searchTerm.value = "loyalty";
    await nextTick();
    pick(
      search,
      "loyalty-banner",
      "dms.mockup.design_system.jump_kind_composition",
    )();
    expect(state.selected.value).toEqual({
      card: "compositions",
      composition: "loyalty-banner",
    });
  });

  it("opens the page of a Used in row on the first block that uses the component (fails when the row opens the page with nothing selected)", async () => {
    const { workbench, state } = fakeWorkbench();
    const search = await mountSearch(workbench);
    search.searchTerm.value = "kpi";
    await nextTick();
    pick(search, "Orders", "KPI card")();
    await nextTick();
    expect(state.mode.value).toBe("pages");
    expect(state.pageId.value).toBe("orders");
    expect(state.selection.value).toBe("/pages/1/tree/0");
  });

  it("opens the database explorer on the table, from the Design system tab (fails when the explorer stays shut or another table is selected)", async () => {
    const { workbench, state } = fakeWorkbench();
    state.isOpen.value = false;
    const search = await mountSearch(workbench);
    pick(search, "orders", "dms.mockup.search.table")();
    expect(state.mode.value).toBe("pages");
    expect(state.isOpen.value).toBe(true);
    expect(state.table.value).toBe("orders");
  });

  it("keeps the explorer open when it already is, rather than toggling it shut (fails when a table result closes an open explorer)", async () => {
    const { workbench, state } = fakeWorkbench();
    state.mode.value = "pages";
    state.isOpen.value = true;
    const search = await mountSearch(workbench);
    pick(search, "orders", "dms.mockup.search.table")();
    expect(state.isOpen.value).toBe(true);
    expect(state.table.value).toBe("orders");
  });

  it("opens a comment's page with its card open (fails when the page opens and the card stays shut)", async () => {
    const { workbench, state } = fakeWorkbench();
    const search = await mountSearch(workbench);
    pick(search, "Move the totals above the fold", "Orders")();
    expect(state.pageId.value).toBe("orders");
    expect(state.openId.value).toBe("n-1");
  });
});

describe("what the search keeps of what was opened", () => {
  it("lists what was opened, by search or not, newest first, then the pages, and keeps it per mockup (fails when the list is shared by mockups or records only the search's own picks)", async () => {
    const first = fakeWorkbench("first");
    first.state.mode.value = "pages";
    const search = await mountSearch(first.workbench);
    first.state.pageId.value = "dashboard";
    await nextTick();
    first.state.selected.value = { card: "block:KpiCard" };
    await nextTick();
    first.state.table.value = "orders";
    await nextTick();

    const [recent, pages] = search.groups.value;
    expect(defined(recent).id).toBe("mockup-search-recent");
    expect(defined(defined(recent).items).map((item) => item.label)).toEqual([
      "orders",
      "KPI card",
      "Dashboard",
    ]);
    expect(defined(pages).id).toBe("mockup-search-pages");

    app?.unmount();
    const other = fakeWorkbench("other");
    const elsewhere = await mountSearch(other.workbench);
    expect(elsewhere.groups.value.map(({ id }) => id)).toEqual([
      "mockup-search-pages",
    ]);
  });

  it("records no page while the Overview is on screen (fails when the Overview's absence of a page is recorded as one)", async () => {
    const { workbench, state } = fakeWorkbench("overview");
    state.mode.value = "pages";
    const search = await mountSearch(workbench);
    state.pageId.value = "orders";
    await nextTick();
    state.pageId.value = undefined;
    await nextTick();
    const recent = search.groups.value.find(
      ({ id }) => id === "mockup-search-recent",
    );
    expect(defined(defined(recent).items).map((item) => item.label)).toEqual([
      "Orders",
    ]);
  });

  it("lists the pages and blocks of the space shown and every page of no space, such as a real settings page (fails when a result of another space shows, or a page outside the spaces is held back)", async () => {
    const { workbench, state } = fakeWorkbench();
    state.pages.value = [
      { id: "dashboard", title: "Dashboard", paths: {}, space: "counter" },
      { id: "orders", title: "Orders", paths: {}, space: "handheld" },
      { id: "settings.user.region", title: "Language", paths: {} },
    ];
    state.space.value = "counter";
    const search = await mountSearch(workbench);
    search.searchTerm.value = "any";
    await nextTick();
    const labelsOf = (group: string) =>
      search.groups.value
        .find(({ id }) => id === `mockup-search-${group}`)
        ?.items?.map(({ label }) => label);
    expect(labelsOf("pages")).toEqual(["Dashboard", "Language"]);
    expect(labelsOf("blocks")).toEqual(["Revenue"]);
  });

  it("lists nothing until it opens, so the index is not built for a search nobody uses (fails when groups are built while it is shut)", async () => {
    const { workbench } = fakeWorkbench();
    const search = await mountSearch(workbench);
    search.isOpen.value = false;
    expect(search.groups.value).toEqual([]);
  });

  it("marks only the Used in group with ignoreFilter so the palette keeps rows that carry a page's name (fails when the search's own filter drops them)", async () => {
    const { workbench } = fakeWorkbench();
    const search = await mountSearch(workbench);
    search.searchTerm.value = "kpi";
    expect(
      search.groups.value
        .filter(({ ignoreFilter }) => ignoreFilter)
        .map(({ id }) => id),
    ).toEqual(["mockup-search-usedIn"]);
  });
});
