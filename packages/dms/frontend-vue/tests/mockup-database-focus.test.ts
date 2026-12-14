// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  all,
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
  diagramReady,
  diagramView,
  drawnEdges,
  drawnTables,
  ENTITIES,
  find,
  mount,
  openExplorer,
  PAGES,
  PAGES_SEGMENT,
  press,
  unmount,
  viewer,
} from "./helpers/mockup-database";
import { defined } from "./helpers/defined";
import { drag } from "./helpers/flow-drag";
import { flush, mockupState } from "./helpers/mockup-runtime";
import type { MockupEntityState } from "../layers/dms-ui/app/entries/utils/mockup";

const RIGHT = '[data-dms-drawer="right"]';
const TITLE = "[data-dms-mockup-inspector-title]";
const SELECTION = "[data-dms-selection-pill]";
const INSPECT = "[data-dms-selection-action]";
const ISOLATE = "[data-dms-selection-isolate]";
const SCHEME = "[data-dms-canvas-scheme]";
const EXPLORER = "[data-dms-mockup-database]";
const STRIP = "[data-dms-mockup-database-view]";
const DIAGRAM = "[data-dms-mockup-database-diagram]";
const NODE_BOX = "[data-dms-mockup-database-node]";
const HAND = "[data-dms-canvas-tool-hand]";
const POINTER = "[data-dms-canvas-tool-pointer]";

/** A chain of tables, customers ← orders ← invoices ← payments, so a table has a neighbour two hops away. */
const CHAIN: MockupEntityState[] = [
  ...ENTITIES,
  {
    name: "invoices",
    fields: [
      { name: "id", type: "string" },
      { name: "orderId", type: "ref", to: "orders" },
    ],
    rows: [],
    pages: [],
  },
  {
    name: "payments",
    fields: [
      { name: "id", type: "string" },
      { name: "invoiceId", type: "ref", to: "invoices" },
    ],
    rows: [],
    pages: [],
  },
];

const node = (name: string) => `.vue-flow__node[data-id="${name}"]`;

afterEach(unmount);

describe("the DB explorer's selection pill", () => {
  it("shows the clicked table's name with Inspect and Isolate, and none once the canvas is clicked (fails when the pill shows with no table, names another table, or lacks a button)", async () => {
    await openExplorer({ entities: CHAIN });
    expect(find(SELECTION)).toBeNull();

    await click(node("orders"));

    expect(find(SELECTION)?.textContent).toContain("orders");
    expect(find(INSPECT)?.textContent?.trim()).toBe(
      "dms.mockup.database_inspect",
    );
    expect(find(ISOLATE)?.textContent?.trim()).toBe(
      "dms.mockup.overview_isolate",
    );
    expect(find(ISOLATE)?.dataset.dmsSelectionIsolate).toBe("off");

    await click(".vue-flow__pane");
    expect(find(SELECTION)).toBeNull();
  });

  it("draws the pill from the explorer, over the canvas, not in the flow canvas's top-centre panel, and leaves the Data view without one (fails when the pill stays in the flow canvas's panel, at its own height, or shows over the rows)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));

    const pill = find(SELECTION);
    expect(pill?.dataset.dmsSelectionPill).toBe("database");
    expect(pill?.closest(EXPLORER)).not.toBeNull();
    expect(pill?.closest("[data-dms-mockup-database-diagram]")).toBeNull();
    expect(pill?.closest(".vue-flow__panel")).toBeNull();
    expect(pill?.parentElement?.className).toContain("top-13.25");

    await click(DATA_VIEW);
    expect(find(SELECTION)).toBeNull();
  });

  it("names a table that is isolated with no table open, and offers no Inspect for it (fails when Inspect stays with nothing open to inspect)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    await click(ISOLATE);
    await click(".vue-flow__pane");

    expect(find(SELECTION)?.textContent).toContain("orders");
    expect(find(INSPECT)).toBeNull();
    expect(find(ISOLATE)?.dataset.dmsSelectionIsolate).toBe("on");
  });

  it("unfolds the right panel on the selected table with Inspect (fails when Inspect leaves the panel folded behind its rail, or shows another table)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    await click(`${RIGHT} [data-dms-mockup-panel-close="right"]`);
    expect(find(RIGHT)).toBeNull();

    await click(INSPECT);

    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("orders");
  });

  it("leaves only the selected table and its neighbours on Isolate, with no arc to a hidden table, and shows all again on a second click (fails when a two-hop table stays, an arc dangles, or the toggle does not restore every table)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));

    await click(ISOLATE);

    expect(drawnTables()).toEqual(["customers", "orders", "invoices"]);
    expect(drawnEdges().map(([label]) => label)).toEqual([
      "Edge from orders to customers",
      "Edge from invoices to orders",
    ]);
    expect(find(ISOLATE)?.textContent?.trim()).toBe(
      "dms.mockup.database_show_all",
    );
    expect(find(ISOLATE)?.dataset.dmsSelectionIsolate).toBe("on");

    await click(ISOLATE);

    expect(drawnTables()).toEqual([
      "customers",
      "orders",
      "invoices",
      "payments",
    ]);
    expect(find(ISOLATE)?.textContent?.trim()).toBe(
      "dms.mockup.overview_isolate",
    );
  });

  it("keeps the isolated set when another visible table is clicked, and names it (fails when a click on a neighbour changes or drops the isolation)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    await click(ISOLATE);

    await click(node("customers"));

    expect(drawnTables()).toEqual(["customers", "orders", "invoices"]);
    expect(find(SELECTION)?.textContent).toContain("customers");
    expect(find(ISOLATE)?.dataset.dmsSelectionIsolate).toBe("on");
  });

  it("steps back on Escape: every table first, then the selection, then the explorer closes (fails when one Escape does two steps, or Escape closes the explorer while a table is isolated)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    await click(ISOLATE);

    await press("Escape");
    expect(drawnTables()).toHaveLength(4);
    expect(find(SELECTION)?.textContent).toContain("orders");

    await press("Escape");
    expect(find(SELECTION)).toBeNull();
    expect(find(EXPLORER)).not.toBeNull();

    await press("Escape");
    expect(find(EXPLORER)).toBeNull();
  });

  it("keeps the isolation through the Data view and back, and drops it when the explorer closes (fails when the diagram forgets it on the switch, or it outlives the explorer)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    await click(ISOLATE);

    await click(DATA_VIEW);
    await click(DIAGRAM_VIEW);
    expect(drawnTables()).toEqual(["customers", "orders", "invoices"]);

    await click(PAGES_SEGMENT);
    await click(DATABASE_SEGMENT);
    expect(drawnTables()).toHaveLength(4);
  });

  it("drops the isolation when the isolated table leaves the published state (fails when the diagram stays on a table that no longer exists)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("payments"));
    await click(ISOLATE);
    expect(drawnTables()).toEqual(["invoices", "payments"]);

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, entities: ENTITIES }),
    );

    expect(drawnTables()).toEqual(["customers", "orders"]);
  });
});

const isDark = (element: Element | null | undefined) =>
  element?.classList.contains("dark");

describe("the DB explorer's canvas scheme", () => {
  it("darkens the table nodes alone with the scheme button, and Shift+D does the same (fails when the explorer, the flow canvas or the legend darkens with the nodes, when the button is missing, or when Shift+D does nothing in the explorer)", async () => {
    await openExplorer({ entities: ENTITIES });
    const nodes = () => all(NODE_BOX).map(isDark);
    const rest = () => [
      isDark(find(EXPLORER)),
      isDark(find(".dms-flow-canvas")),
      isDark(find("[data-dms-mockup-database-legend]")),
    ];
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("light");
    expect(nodes()).toEqual([false, false]);

    await click(SCHEME);
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("dark");
    expect(find(SCHEME)?.getAttribute("aria-pressed")).toBe("true");
    expect(nodes()).toEqual([true, true]);
    expect(rest()).toEqual([false, false, false]);

    await press("D", { shiftKey: true });
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("light");
    expect(nodes()).toEqual([false, false]);
  });

  it("leaves the Data view in the user's preference and shares the scheme with the viewer's own button (fails when the Data view darkens with the canvas, or closing the explorer resets the scheme)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click(SCHEME);
    await click(PAGES_SEGMENT);
    await click(DATABASE_SEGMENT);
    await diagramReady();
    expect(find(SCHEME)?.getAttribute("aria-pressed")).toBe("true");

    await click(DATA_VIEW);
    expect(isDark(find(EXPLORER))).toBe(false);
    expect(find(EXPLORER)?.querySelector(".dark")).toBeNull();

    await click(PAGES_SEGMENT);
    expect(find(EXPLORER)).toBeNull();
    expect(find(SCHEME)?.getAttribute("aria-pressed")).toBe("true");
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("dark");
  });
});

describe("the DB explorer's tool", () => {
  const pane = () => defined(find(".vue-flow__viewport"));

  it("shows the Hand chosen on Pages as pressed, and pans on a left drag (fails when the diagram keeps a tool of its own that opens on Select)", async () => {
    await mount({ entities: ENTITIES });
    await click(HAND);
    await click(DATABASE_SEGMENT);
    await diagramReady();
    expect(find(HAND)?.getAttribute("aria-pressed")).toBe("true");
    expect(find(POINTER)?.getAttribute("aria-pressed")).toBe("false");

    const before = diagramView();
    await drag(pane(), 0, 300, 80);
    await flush();
    expect(diagramView().x - before.x).toBe(80);
  });

  it("does not pan on a left drag with Select, and Select chosen over the explorer is still there on Pages (fails when the explorer's choice stays in the diagram, or Select pans)", async () => {
    await mount({ entities: ENTITIES });
    await click(HAND);
    await click(DATABASE_SEGMENT);
    await diagramReady();
    await click(POINTER);

    const before = diagramView();
    await drag(pane(), 0, 300, 80);
    await flush();
    expect(diagramView().x).toBe(before.x);

    await click(PAGES_SEGMENT);
    expect(find(POINTER)?.getAttribute("aria-pressed")).toBe("true");
    expect(find(HAND)?.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("the DB explorer's canvas with a table open", () => {
  it("hangs the pill from the strip's bottom edge: its box is the stage under the Diagram/Data strip, not the section (fails when the pill sits in the unpositioned section, 8px under the strip)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));

    const stage = find(SELECTION)?.parentElement?.parentElement;
    expect(stage?.dataset.dmsMockupDatabaseStage).toBeDefined();
    expect(stage?.className).toContain("relative");
    expect(stage?.previousElementSibling).toBe(find(STRIP));
    expect(stage?.contains(find(DIAGRAM))).toBe(true);
  });

  it("fades no table on a selection: the open table is ringed, a linked one has its relation rows tinted and a table apart keeps full opacity (fails when a table apart from the open one gets a faded state or an opacity class)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));

    const boxes = all(NODE_BOX);
    expect(boxes.map((box) => box.dataset.dmsMockupDatabaseNode)).toEqual(
      expect.arrayContaining(["customers", "orders", "invoices", "payments"]),
    );
    for (const box of boxes) {
      expect(box.className).not.toMatch(/opacity/);
      expect(box.dataset.focus).not.toBe("faded");
    }
    const apart = defined(find('[data-dms-mockup-database-node="payments"]'));
    expect(apart.dataset.focus).toBeUndefined();
    expect(apart.querySelector("[data-linked]")).toBeNull();
    const linked = defined(find('[data-dms-mockup-database-node="customers"]'));
    expect(linked.dataset.focus).toBe("linked");
    expect(linked.querySelector("[data-linked]")).not.toBeNull();
  });
});
