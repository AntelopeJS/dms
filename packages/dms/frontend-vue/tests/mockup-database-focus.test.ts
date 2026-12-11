// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
  drawnEdges,
  drawnTables,
  ENTITIES,
  find,
  openExplorer,
  PAGES,
  PAGES_SEGMENT,
  press,
  unmount,
  viewer,
} from "./helpers/mockup-database";
import { findInDrawers } from "./helpers/mockup-drawers";
import { mockupState } from "./helpers/mockup-runtime";
import type { MockupEntityState } from "../layers/dms-ui/app/entries/utils/mockup";

const DRAWER = "[data-dms-mockup-database-drawer]";
const SELECTION = "[data-dms-selection-pill]";
const INSPECT = "[data-dms-selection-action]";
const ISOLATE = "[data-dms-selection-isolate]";
const SCHEME = "[data-dms-canvas-scheme]";
const EXPLORER = "[data-dms-mockup-database]";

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

  it("opens the drawer of the selected table with Inspect (fails when Inspect opens nothing or another table's drawer)", async () => {
    await openExplorer({ entities: CHAIN });
    await click(node("orders"));
    expect(findInDrawers(DRAWER)).toBeNull();

    await click(INSPECT);

    expect(findInDrawers('[role="dialog"] h2')?.textContent?.trim()).toBe(
      "orders",
    );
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

describe("the DB explorer's canvas scheme", () => {
  it("flips the explorer and its toolbar button with the scheme button, and Shift+D does the same (fails when the button is missing, flips another canvas, or Shift+D does nothing in the explorer)", async () => {
    await openExplorer({ entities: ENTITIES });
    const explorer = () => find(EXPLORER);
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("light");
    expect(explorer()?.classList.contains("dark")).toBe(false);

    await click(SCHEME);
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("dark");
    expect(find(SCHEME)?.getAttribute("aria-pressed")).toBe("true");
    expect(explorer()?.classList.contains("dark")).toBe(true);

    await press("D", { shiftKey: true });
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("light");
    expect(explorer()?.classList.contains("dark")).toBe(false);
  });

  it("draws the Data view in the scheme too, and shares it with the viewer's own button (fails when the Data view stays light, or closing the explorer resets the scheme)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click(SCHEME);

    await click(DATA_VIEW);
    expect(find(EXPLORER)?.classList.contains("dark")).toBe(true);

    await click(PAGES_SEGMENT);
    expect(find(EXPLORER)).toBeNull();
    expect(find(SCHEME)?.getAttribute("aria-pressed")).toBe("true");
    expect(find(SCHEME)?.dataset.dmsCanvasScheme).toBe("dark");
  });
});
