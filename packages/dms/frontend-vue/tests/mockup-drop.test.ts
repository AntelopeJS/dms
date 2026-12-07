import { describe, expect, it } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import {
  dropEdit,
  dropTarget,
  insertionAfter,
  layerDrop,
  type MockupDrag,
  type MockupDropContext,
} from "../layers/dms-ui/app/entries/utils/mockupDrop";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";

function block(
  type: string,
  extra: Partial<MockupBlockType> = {},
): MockupBlockType {
  return {
    type,
    componentName: type,
    meta: { name: type },
    config: {},
    defaults: {},
    ...extra,
  };
}

const CATALOG = new Map(
  [
    block("Grid", { container: true }),
    block("GridRow", { container: true }),
    block("PageToolbar", { container: true, allowedChildren: ["LiveToggle"] }),
    block("KpiCard"),
    block("ChartCard"),
    block("LiveToggle"),
  ].map((entry) => [entry.type, entry]),
);

const SPEC: MockupSpecDocument = {
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [
        {
          type: "Grid",
          children: [
            {
              id: "kpis",
              type: "GridRow",
              children: [
                { id: "revenue", type: "KpiCard" },
                { id: "orders", type: "KpiCard" },
              ],
            },
          ],
        },
        { type: "ChartCard" },
        { type: "PageToolbar", children: [{ id: "live", type: "LiveToggle" }] },
      ],
    },
  ],
};

const GRID = "/pages/0/tree/0";
const ROW = `${GRID}/children/0`;
const REVENUE = `${ROW}/children/0`;
const ORDERS = `${ROW}/children/1`;
const CHART = "/pages/0/tree/1";
const TOOLBAR = "/pages/0/tree/2";

const CONTEXT: MockupDropContext = {
  spec: SPEC,
  page: 0,
  catalog: CATALOG,
  paths: {
    "block-0": GRID,
    "block-0.kpis": ROW,
    "block-0.kpis.revenue": REVENUE,
    "block-0.kpis.orders": ORDERS,
    "block-1": CHART,
    "block-2": TOOLBAR,
    "block-2.live": `${TOOLBAR}/children/0`,
  },
  blocks: [
    { path: "block-0", rect: { x: 0, y: 0, width: 1000, height: 200 } },
    { path: "block-0.kpis", rect: { x: 0, y: 0, width: 1000, height: 100 } },
    {
      path: "block-0.kpis.revenue",
      rect: { x: 0, y: 0, width: 490, height: 100 },
    },
    {
      path: "block-0.kpis.orders",
      rect: { x: 510, y: 0, width: 490, height: 100 },
    },
    { path: "block-1", rect: { x: 0, y: 220, width: 1000, height: 200 } },
    { path: "block-2", rect: { x: 0, y: 440, width: 1000, height: 40 } },
    { path: "block-2.live", rect: { x: 0, y: 440, width: 100, height: 40 } },
  ],
};

const ADD_KPI: MockupDrag = { kind: "add", type: "KpiCard" };

describe("dropTarget", () => {
  it("drops beside a leaf in a row by which half the pointer is on, the line between the two (fails on a stack's vertical reading)", () => {
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 400, y: 50 })).toEqual({
      parent: ROW,
      index: 1,
      line: { x: 507, y: 0, width: 3, height: 100 },
    });
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 100, y: 50 })).toMatchObject({
      parent: ROW,
      index: 0,
    });
  });

  it("drops beside a leaf of the page by its upper or lower half (fails when the line is drawn after the wrong block)", () => {
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 500, y: 250 })).toEqual({
      parent: null,
      index: 1,
      line: { x: 0, y: 217, width: 1000, height: 3 },
    });
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 500, y: 400 })).toMatchObject({
      parent: null,
      index: 2,
    });
  });

  it("drops at the end of the page below every block (fails when a drop outside the blocks is lost)", () => {
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 500, y: 900 })).toEqual({
      parent: null,
      index: 3,
      line: { x: 0, y: 480, width: 1000, height: 3 },
    });
  });

  it("never drops a type into a container that does not take it (fails when allowedChildren is ignored)", () => {
    expect(dropTarget(CONTEXT, ADD_KPI, { x: 500, y: 460 })).toMatchObject({
      parent: null,
    });
    expect(
      dropTarget(
        CONTEXT,
        { kind: "add", type: "LiveToggle" },
        { x: 500, y: 460 },
      ),
    ).toMatchObject({ parent: TOOLBAR, index: 1 });
  });

  it("never drops a moved node inside itself (fails when a row lands in its own children)", () => {
    const drag: MockupDrag = { kind: "move", pointer: ROW, type: "GridRow" };
    const target = dropTarget(CONTEXT, drag, { x: 400, y: 50 });
    expect(target.parent).toBe(GRID);
    expect(target.line).toEqual({ x: 8, y: 8, width: 984, height: 3 });
  });
});

describe("dropEdit", () => {
  it("counts a move down its own list without the node itself (fails on an off-by-one drop)", () => {
    const drag: MockupDrag = {
      kind: "move",
      pointer: REVENUE,
      type: "KpiCard",
    };
    expect(
      dropEdit(drag, { parent: ROW, index: 2 }, "orders", () => ({
        node: {},
        fixtures: {},
      })),
    ).toEqual({
      kind: "moveNode",
      from: REVENUE,
      parent: ROW,
      index: 1,
    });
    expect(
      dropEdit(drag, { parent: null, index: 1 }, "orders", () => ({
        node: {},
        fixtures: {},
      })),
    ).toEqual({
      kind: "moveNode",
      from: REVENUE,
      parent: null,
      index: 1,
    });
  });

  it("inserts the node a new block starts as (fails when the drop ignores its target)", () => {
    expect(
      dropEdit(ADD_KPI, { parent: ROW, index: 1 }, "orders", () => ({
        node: { type: "KpiCard" },
        fixtures: {},
      })),
    ).toEqual({
      kind: "insertNode",
      parent: ROW,
      page: "orders",
      index: 1,
      node: { type: "KpiCard" },
      fixtures: {},
    });
  });
});

const LIVE = `${TOOLBAR}/children/0`;

function rowIds(spec: MockupSpecDocument): string[] {
  const row = spec.pages[0]?.tree[0]?.children?.[0];
  return (row?.children ?? []).map((node) => node.id ?? "");
}

describe("layerDrop", () => {
  it("drops before a leaf row by its top half and after it by its bottom half (fails when the halves are swapped or after forgets the +1)", () => {
    expect(layerDrop(SPEC, CATALOG, CHART, REVENUE, 0.1)).toEqual({
      parent: ROW,
      index: 0,
      over: REVENUE,
      zone: "before",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, REVENUE, 0.9)).toEqual({
      parent: ROW,
      index: 1,
      over: REVENUE,
      zone: "after",
    });
  });

  it("drops at the end of a container's children by the middle of its row, beside it by its edges (fails when a container is never entered, or when its edges enter it too)", () => {
    expect(layerDrop(SPEC, CATALOG, CHART, GRID, 0.5)).toEqual({
      parent: GRID,
      index: 1,
      over: GRID,
      zone: "inside",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, ROW, 0.5)).toMatchObject({
      parent: ROW,
      index: 2,
      zone: "inside",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, GRID, 0.1)).toMatchObject({
      parent: null,
      index: 0,
      zone: "before",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, GRID, 0.9)).toMatchObject({
      parent: null,
      index: 1,
      zone: "after",
    });
  });

  it("draws the line after a container below the last row of its subtree, where the node lands (fails when the line sits under the container's own row, above its children)", () => {
    expect(layerDrop(SPEC, CATALOG, CHART, GRID, 0.9)).toEqual({
      parent: null,
      index: 1,
      over: ORDERS,
      zone: "after",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, TOOLBAR, 0.9)).toMatchObject({
      over: LIVE,
      zone: "after",
    });
    expect(layerDrop(SPEC, CATALOG, CHART, TOOLBAR, 0.1)).toMatchObject({
      over: TOOLBAR,
      zone: "before",
    });
  });

  it("takes a node out of its container by a row of the page root (fails when the parent of the row is taken from the dragged node)", () => {
    expect(layerDrop(SPEC, CATALOG, REVENUE, CHART, 0.9)).toEqual({
      parent: null,
      index: 2,
      over: CHART,
      zone: "after",
    });
  });

  it("never enters a leaf: its middle falls to the nearer edge (fails when any block is entered)", () => {
    expect(layerDrop(SPEC, CATALOG, REVENUE, CHART, 0.4)).toMatchObject({
      parent: null,
      index: 1,
      zone: "before",
    });
    expect(layerDrop(SPEC, CATALOG, REVENUE, CHART, 0.6)).toMatchObject({
      parent: null,
      index: 2,
      zone: "after",
    });
  });

  it("never enters a container whose allowedChildren leave the type out, and falls back to its edges (fails when allowedChildren is ignored)", () => {
    expect(layerDrop(SPEC, CATALOG, REVENUE, TOOLBAR, 0.5)).toMatchObject({
      parent: null,
      index: 3,
      zone: "after",
    });
    expect(layerDrop(SPEC, CATALOG, LIVE, TOOLBAR, 0.5)).toMatchObject({
      parent: TOOLBAR,
      index: 1,
      zone: "inside",
    });
  });

  it("refuses a row whose parent and itself both leave the type out (fails when it lands the type under a container that refuses it)", () => {
    expect(layerDrop(SPEC, CATALOG, REVENUE, LIVE, 0.1)).toBeUndefined();
    expect(layerDrop(SPEC, CATALOG, REVENUE, LIVE, 0.5)).toBeUndefined();
    expect(layerDrop(SPEC, CATALOG, REVENUE, LIVE, 0.9)).toBeUndefined();
  });

  it("refuses the dragged row and every row under it, at any height (fails when a node can land in itself)", () => {
    for (const fraction of [0, 0.1, 0.5, 0.9, 1]) {
      expect(layerDrop(SPEC, CATALOG, GRID, GRID, fraction)).toBeUndefined();
      expect(layerDrop(SPEC, CATALOG, GRID, ROW, fraction)).toBeUndefined();
      expect(layerDrop(SPEC, CATALOG, GRID, REVENUE, fraction)).toBeUndefined();
    }
  });

  it("refuses a node or a row the spec does not have, and a row of another page (fails when it answers a drop moveNode cannot make)", () => {
    const twoPages: MockupSpecDocument = {
      pages: [
        ...SPEC.pages,
        { id: "other", title: "Other", tree: [{ type: "KpiCard" }] },
      ],
    };
    expect(
      layerDrop(twoPages, CATALOG, CHART, "/pages/1/tree/0", 0.9),
    ).toBeUndefined();
    expect(
      layerDrop(twoPages, CATALOG, "/pages/1/tree/0", CHART, 0.9),
    ).toBeUndefined();
    expect(
      layerDrop(SPEC, CATALOG, "/pages/0/tree/9", CHART, 0.9),
    ).toBeUndefined();
    expect(
      layerDrop(SPEC, CATALOG, CHART, "/pages/0/tree/9", 0.9),
    ).toBeUndefined();
  });
});

describe("layerDrop through dropEdit", () => {
  it("moves down its own list through dropEdit without counting the node twice (fails when the layers drop skips the -1 correction)", () => {
    const below = layerDrop(SPEC, CATALOG, REVENUE, ORDERS, 0.9);
    expect(below).toMatchObject({ parent: ROW, index: 2 });
    if (!below) throw new Error("no drop");
    const edit = dropEdit(
      { kind: "move", pointer: REVENUE, type: "KpiCard" },
      below,
      "orders",
      () => ({ node: {}, fixtures: {} }),
    );
    expect(edit).toEqual({
      kind: "moveNode",
      from: REVENUE,
      parent: ROW,
      index: 1,
    });
    expect(rowIds(applyMockupEdit(SPEC, edit).spec)).toEqual([
      "orders",
      "revenue",
    ]);
  });

  it("changes nothing when the node is dropped inside the container it already ends (fails when the end of a list counts the node itself twice)", () => {
    const end = layerDrop(SPEC, CATALOG, ORDERS, ROW, 0.5);
    expect(end).toMatchObject({ parent: ROW, index: 2, zone: "inside" });
    if (!end) throw new Error("no drop");
    const edit = dropEdit(
      { kind: "move", pointer: ORDERS, type: "KpiCard" },
      end,
      "orders",
      () => ({ node: {}, fixtures: {} }),
    );
    expect(applyMockupEdit(SPEC, edit).spec).toBe(SPEC);
  });
});

describe("insertionAfter", () => {
  it("adds right after the selection, climbing out of a container that does not take the type (fails on an insert the backend refuses)", () => {
    expect(insertionAfter(SPEC, 0, REVENUE, "KpiCard", CATALOG)).toEqual({
      parent: ROW,
      index: 1,
    });
    expect(
      insertionAfter(SPEC, 0, `${TOOLBAR}/children/0`, "KpiCard", CATALOG),
    ).toEqual({ parent: null, index: 3 });
  });

  it("adds at the end of the page when nothing is selected (fails when it lands first)", () => {
    expect(insertionAfter(SPEC, 0, undefined, "KpiCard", CATALOG)).toEqual({
      parent: null,
      index: 3,
    });
  });
});

describe("a page with no block, as a blank mockup starts", () => {
  const BLANK: MockupSpecDocument = {
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
  const EMPTY: MockupDropContext = {
    spec: BLANK,
    page: 0,
    catalog: CATALOG,
    paths: {},
    blocks: [],
  };

  it("takes a dragged block first on the page, and inserts it as the page's first node (fails on a drop that finds no target or an insert outside the page)", () => {
    const target = dropTarget(EMPTY, ADD_KPI, { x: 300, y: 200 });

    expect(target).toMatchObject({ parent: null, index: 0 });
    expect(
      dropEdit(ADD_KPI, target, "home", () => ({
        node: { id: "kpi", type: "KpiCard" },
        fixtures: {},
      })),
    ).toMatchObject({
      kind: "insertNode",
      parent: null,
      page: "home",
      index: 0,
    });
  });

  it("adds a block from the keyboard at the start of the page (fails on an index past the end of an empty tree)", () => {
    expect(insertionAfter(BLANK, 0, undefined, "KpiCard", CATALOG)).toEqual({
      parent: null,
      index: 0,
    });
  });
});
