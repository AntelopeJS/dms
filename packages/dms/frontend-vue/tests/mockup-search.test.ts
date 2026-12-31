// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import {
  isRecentTarget,
  MOCKUP_SEARCH_RECENT_LIMIT,
  mockupSearchGroups,
  mockupSearchIndex,
  mockupUsedIn,
  recordRecentTarget,
  type MockupSearchEntry,
  type MockupSearchSource,
  type MockupSearchTarget,
} from "../layers/dms-ui/app/entries/utils/mockupSearch";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { matchShortcuts } from "../layers/dms-ui/app/entries/utils/mockupShortcuts";
import { defined } from "./helpers/defined";
import { KPI_MOLECULE_BLOCK_TYPE as KPI } from "./helpers/mockup-block-fixtures";

const SPEC: MockupSpecDocument = {
  pages: [
    {
      id: "dashboard",
      title: "Dashboard",
      tree: [
        { type: "KpiCard", id: "b-1", options: { title: "Revenue" } },
        { type: "KpiCard", id: "b-2", options: { title: "Margin" } },
        { type: "Card", options: { label: "Quick links" } },
        { type: "Spacer" },
      ],
    },
    {
      id: "orders",
      title: "Orders",
      fixtures: { orders: { entity: "orders", rows: [{ name: "Durand SA" }] } },
      tree: [
        {
          type: "Grid",
          children: [
            { type: "KpiCard", options: { title: "Waiting" } },
            { type: "Composition", options: { uses: "loyalty-banner" } },
          ],
        },
        { type: "KpiCard", options: { title: "Late" } },
      ],
    },
    { id: "customers", title: "Customers", tree: [] },
  ],
};

function note(
  id: string,
  text: string,
  overrides: Partial<MockupAnnotation> = {},
): MockupAnnotation {
  return {
    id,
    anchor: { page: "orders" },
    offset: { x: 0.5, y: 0.5 },
    page: "orders",
    text,
    status: "open",
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

function source(
  overrides: Partial<MockupSearchSource> = {},
): MockupSearchSource {
  return {
    pages: SPEC.pages.map(({ id, title }) => ({ id, title })),
    spec: SPEC,
    blockName: (type) => (type === "KpiCard" ? "KPI card" : undefined),
    cards: buildCanvasCards([KPI], []).list,
    cardTitle: (card) => ("text" in card.title ? card.title.text : card.id),
    compositions: ["loyalty-banner"],
    tables: [
      {
        name: "orders",
        badges: [],
        columns: [
          { name: "id", type: "number", role: "key" },
          { name: "total", type: "price", role: "plain" },
        ],
      },
    ],
    notes: [
      note("n-open", "Move the totals above the fold"),
      note("n-done", "Rename the tab", { status: "resolved" }),
    ],
    labels: {
      localize: (text) => (text === "$quick" ? "Quick access" : text),
      componentKind: (kind) => `kind:${kind}`,
      table: "Table",
    },
    ...overrides,
  };
}

function of(entries: readonly MockupSearchEntry[], group: string) {
  return entries.filter((entry) => entry.group === group);
}

const labels = (entries: readonly MockupSearchEntry[]) =>
  entries.map((entry) => entry.label);

describe("the mockup search index", () => {
  it("lists a page by its title and its address, so a search for either finds it (fails when the address is left out of what is searched)", () => {
    const pages = of(mockupSearchIndex(source()), "pages");
    expect(pages.map(({ label, suffix }) => [label, suffix])).toEqual([
      ["Dashboard", "/dashboard"],
      ["Orders", "/orders"],
      ["Customers", "/customers"],
    ]);
    expect(pages[1]?.target).toEqual({ kind: "page", page: "orders" });
  });

  it("lists the blocks that have a title or a label, each pointing at its spec pointer, and none that has neither (fails when a bare Spacer is listed or a block points at its page)", () => {
    const blocks = of(mockupSearchIndex(source()), "blocks");
    expect(labels(blocks)).toEqual([
      "Revenue",
      "Margin",
      "Quick links",
      "Waiting",
      "Late",
    ]);
    expect(defined(blocks[3]).target).toEqual({
      kind: "block",
      page: "orders",
      pointer: "/pages/1/tree/0/children/0",
    });
    expect(defined(blocks[0]).suffix).toBe("Dashboard · KPI card");
  });

  it("reads a block's label through the interface's language (fails when an i18n key is listed as written)", () => {
    const spec: MockupSpecDocument = {
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [{ type: "Card", options: { title: "$quick" } }],
        },
      ],
    };
    const blocks = of(
      mockupSearchIndex(
        source({ spec, pages: [{ id: "home", title: "Home" }] }),
      ),
      "blocks",
    );
    expect(labels(blocks)).toEqual(["Quick access"]);
  });

  it("lists the design system's components and the project's compositions, and no card of the project lane (fails when the compositions lane card is listed as a component)", () => {
    const components = of(mockupSearchIndex(source()), "components");
    const names = labels(components);
    expect(names).toContain("KPI card");
    expect(names).toContain("loyalty-banner");
    expect(names).not.toContain("compositions");
    expect(names).not.toContain("to_create");
    const composition = defined(
      components.find(({ label }) => label === "loyalty-banner"),
    );
    expect(composition.target).toEqual({
      kind: "component",
      card: "composition:loyalty-banner",
    });
  });

  it("lists each table and each of its columns, a column pointing at its table (fails when a column has no table to open)", () => {
    const tables = of(mockupSearchIndex(source()), "tables");
    expect(tables.map(({ label, target }) => [label, target])).toEqual([
      ["orders", { kind: "table", table: "orders" }],
      ["id", { kind: "table", table: "orders", column: "id" }],
      ["total", { kind: "table", table: "orders", column: "total" }],
    ]);
  });

  it("lists the open comments with the page they are on, and not a resolved one or one whose page is gone (fails when a resolved note is searchable)", () => {
    const { target, label } = defined(
      of(mockupSearchIndex(source()), "comments")[0],
    );
    expect(label).toBe("Move the totals above the fold");
    expect(target).toEqual({ kind: "comment", page: "orders", note: "n-open" });

    const entries = mockupSearchIndex(
      source({
        notes: [
          note("n-open", "kept"),
          note("n-done", "dropped", { status: "resolved" }),
          note("n-gone", "removed with its block", { page: undefined }),
        ],
      }),
    );
    expect(labels(of(entries, "comments"))).toEqual(["kept"]);
  });

  it("lists the pages, blocks, open comments and component uses of the space shown alone, and every table and component (fails when a result on a page of another space stays, or a component goes with its uses)", () => {
    const entries = mockupSearchIndex(
      source({ inSpace: (page) => page !== "orders" }),
    );

    expect(labels(of(entries, "pages"))).toEqual(["Dashboard", "Customers"]);
    expect(labels(of(entries, "blocks"))).toEqual([
      "Revenue",
      "Margin",
      "Quick links",
    ]);
    expect(of(entries, "comments")).toEqual([]);
    expect(of(entries, "tables")).toHaveLength(3);
    expect(labels(of(entries, "components"))).toContain("loyalty-banner");
    expect(mockupUsedIn("kpi", entries).map(({ label }) => label)).toEqual([
      "Dashboard",
    ]);
    expect(mockupUsedIn("loyalty", entries)).toEqual([]);
  });

  it("indexes no fixture row and no token: nothing it lists holds a row's value (fails when fixtures are walked as text)", () => {
    const entries = mockupSearchIndex(source());
    const text = entries.map((entry) =>
      [entry.label, entry.suffix, entry.searchText].join(" "),
    );
    expect(text.some((line) => line.includes("Durand SA"))).toBe(false);
    expect(new Set(entries.map(({ group }) => group))).toEqual(
      new Set(["pages", "blocks", "components", "tables", "comments"]),
    );
  });
});

describe("the pages that use a component", () => {
  it("lists one row per page that uses a component the term names, pointing at the first block on that page that does (fails when a page lists every block, or the last one)", () => {
    const rows = mockupUsedIn("kpi", mockupSearchIndex(source()));
    expect(rows.map(({ label, target }) => [label, target])).toEqual([
      [
        "Dashboard",
        { kind: "usedIn", page: "dashboard", pointer: "/pages/0/tree/0" },
      ],
      [
        "Orders",
        {
          kind: "usedIn",
          page: "orders",
          pointer: "/pages/1/tree/0/children/0",
        },
      ],
    ]);
    expect(rows.every(({ suffix }) => suffix === "KPI card")).toBe(true);
  });

  it("lists the pages of a named composition by the block that uses it (fails when a composition has no places)", () => {
    const rows = mockupUsedIn("loyalty", mockupSearchIndex(source()));
    expect(rows.map(({ label, target }) => [label, target])).toEqual([
      [
        "Orders",
        {
          kind: "usedIn",
          page: "orders",
          pointer: "/pages/1/tree/0/children/1",
        },
      ],
    ]);
  });

  it.each(["kpi", "loyalty"])(
    "names the page of a result for %s as the viewer shows it (fails when a page titled by a translation key is listed as $shop.orders)",
    (term) => {
      const pages = SPEC.pages.map((page) => ({
        ...page,
        title: `$shop.${page.id}`,
      }));
      const index = mockupSearchIndex(source({ spec: { ...SPEC, pages } }));

      expect(labels(mockupUsedIn(term, index))).toContain("Orders");
      expect(labels(mockupUsedIn(term, index)).join()).not.toContain("$shop");
    },
  );

  it("lists nothing for an empty term, for a blank one, and for one no component name holds (fails when every component's pages are listed with no term)", () => {
    const entries = mockupSearchIndex(source());
    expect(mockupUsedIn("", entries)).toEqual([]);
    expect(mockupUsedIn("   ", entries)).toEqual([]);
    expect(mockupUsedIn("zzz", entries)).toEqual([]);
  });

  it("matches a term without regard to case or accents (fails when the term is compared as typed)", () => {
    const entries = mockupSearchIndex(source());
    expect(mockupUsedIn("KPÏ", entries)).toHaveLength(2);
  });
});

describe("the recent list", () => {
  const page = (id: string): MockupSearchTarget => ({ kind: "page", page: id });

  it("puts the newest first and moves a target opened again to the front rather than listing it twice (fails when a repeat is kept in its old place or twice)", () => {
    let list: MockupSearchTarget[] = [];
    for (const target of [page("a"), page("b"), page("a")]) {
      list = recordRecentTarget(list, target);
    }
    expect(list).toEqual([page("a"), page("b")]);
  });

  it("keeps no more than the limit, dropping the oldest (fails when the list grows without bound or drops the newest)", () => {
    let list: MockupSearchTarget[] = [];
    for (let index = 0; index < MOCKUP_SEARCH_RECENT_LIMIT + 3; index += 1) {
      list = recordRecentTarget(list, page(`p${index}`));
    }
    expect(list).toHaveLength(MOCKUP_SEARCH_RECENT_LIMIT);
    expect(list[0]).toEqual(page(`p${MOCKUP_SEARCH_RECENT_LIMIT + 2}`));
  });

  it("tells a table from its column, so opening a table is not opening its column (fails when two targets of one table are one)", () => {
    const table: MockupSearchTarget = { kind: "table", table: "orders" };
    const column: MockupSearchTarget = {
      kind: "table",
      table: "orders",
      column: "id",
    };
    expect(recordRecentTarget([table], column)).toEqual([column, table]);
  });

  it("reads only a page, a component or a table back from storage (fails when a stored block target or garbage is trusted)", () => {
    expect(isRecentTarget({ kind: "page", page: "a" })).toBe(true);
    expect(isRecentTarget({ kind: "component", card: "buttons" })).toBe(true);
    expect(isRecentTarget({ kind: "table", table: "orders" })).toBe(true);
    expect(isRecentTarget({ kind: "block", page: "a", pointer: "/p" })).toBe(
      false,
    );
    expect(isRecentTarget({ kind: "page", page: 3 })).toBe(false);
    expect(isRecentTarget("page")).toBe(false);
    expect(isRecentTarget(null)).toBe(false);
  });
});

describe("the groups the search lists", () => {
  it("lists Recent and then every page while nothing is typed, and leaves the blocks and tables out (fails when the empty search lists everything, or Pages comes first)", () => {
    const entries = mockupSearchIndex(source());
    const groups = mockupSearchGroups(
      entries,
      [
        { kind: "table", table: "orders" },
        { kind: "page", page: "customers" },
        { kind: "component", card: "block:KpiCard" },
      ],
      "",
    );
    expect(groups.map(({ id }) => id)).toEqual(["recent", "pages"]);
    expect(labels([...defined(groups[0]).entries])).toEqual([
      "orders",
      "Customers",
      "KPI card",
    ]);
    expect(defined(groups[1]).entries).toHaveLength(3);
  });

  it("leaves Recent out when nothing was opened, and a target whose page is gone (fails when a dead target shows as a blank row)", () => {
    const entries = mockupSearchIndex(source());
    expect(mockupSearchGroups(entries, [], "").map(({ id }) => id)).toEqual([
      "pages",
    ]);
    const groups = mockupSearchGroups(
      entries,
      [{ kind: "page", page: "deleted" }],
      "",
    );
    expect(groups.map(({ id }) => id)).toEqual(["pages"]);
  });

  it("lists the groups in the agreed order once a term is typed, Used in only when a component's name holds it, and no Recent (fails when the order differs or Recent stays)", () => {
    const entries = mockupSearchIndex(source());
    const recents: MockupSearchTarget[] = [{ kind: "page", page: "orders" }];
    expect(
      mockupSearchGroups(entries, recents, "kpi").map(({ id }) => id),
    ).toEqual([
      "pages",
      "blocks",
      "components",
      "usedIn",
      "tables",
      "comments",
    ]);
    const typed = mockupSearchGroups(entries, recents, "zzz");
    expect(typed.some(({ id }) => id === "usedIn")).toBe(false);
  });
});

describe("the search shortcut", () => {
  const press = (
    init: KeyboardEventInit,
    view: Parameters<typeof matchShortcuts>[1],
  ) =>
    matchShortcuts(new KeyboardEvent("keydown", { key: "k", ...init }), view);

  it("fires on Ctrl K and on Cmd K in the page, the Overview, the preview, the database and the Design system views, and on a bare K in none (fails when the key fires without its modifier)", () => {
    for (const view of [
      "current",
      "overview",
      "preview",
      "database",
      "design",
    ] as const) {
      expect(press({ ctrlKey: true }, view)).toContain("search");
      expect(press({ metaKey: true }, view)).toContain("search");
    }
    expect(press({}, "current")).not.toContain("search");
  });
});
