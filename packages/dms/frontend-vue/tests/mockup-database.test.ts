// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";
import {
  all,
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
  diagramReady,
  diagramView,
  doubleClick,
  drawnEdges,
  drawnTables,
  ENTITIES,
  find,
  listedTables,
  mount,
  openData,
  openExplorer,
  PAGES,
  PAGES_SEGMENT,
  partsOf,
  pickSize,
  press,
  rowCount,
  runtime,
  text,
  typeInto,
  unmount,
  viewer,
  cellsOf,
} from "./helpers/mockup-database";
import {
  allInDrawers,
  clickInDrawers,
  findInDrawers,
} from "./helpers/mockup-drawers";
import { flush, mockupState } from "./helpers/mockup-runtime";

/** The viewer's toolbar, the only one the explorer's diagram has. */
const VIEWER_TOOLBAR = "[data-dms-mockup-zoom-scope]";
const TOOLBARS = "[data-dms-canvas-toolbar]";
const ZOOM_IN = "[data-dms-canvas-zoom-in]";

const DRAWER = "[data-dms-mockup-database-drawer]";
const SELECTION = "[data-dms-selection-pill]";
const COLUMN = "[data-dms-mockup-database-drawer-column]";
const ROW = "[data-dms-mockup-database-drawer-row]";
const ROWS_TAB = "[data-dms-mockup-database-drawer-tabs] [data-value=rows]";

afterEach(unmount);

describe("the Pages / Database switch of the top bar", () => {
  it("enables the Database segment while the state has entities, and disables it otherwise (fails when it is enabled for a mockup with no entities, including one with only a connection)", async () => {
    await mount({});
    expect(find(DATABASE_SEGMENT)?.hasAttribute("disabled")).toBe(true);

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, entities: ENTITIES }),
    );
    expect(find(DATABASE_SEGMENT)?.hasAttribute("disabled")).toBe(false);

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, connection: "crm" }),
    );
    expect(find(DATABASE_SEGMENT)?.hasAttribute("disabled")).toBe(true);
  });

  it("opens the explorer over the canvas on Database and closes it on Pages, and it has no ✕ of its own (fails when Pages does not close it, or the explorer draws a close button)", async () => {
    await mount({ entities: ENTITIES });
    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(find(PAGES_SEGMENT)?.getAttribute("aria-checked")).toBe("true");

    await click(DATABASE_SEGMENT);
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(find(DATABASE_SEGMENT)?.getAttribute("aria-checked")).toBe("true");

    await click(PAGES_SEGMENT);
    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(find(PAGES_SEGMENT)?.getAttribute("aria-checked")).toBe("true");

    await click(DATABASE_SEGMENT);
    expect(find("[data-dms-mockup-database-close]")).toBeNull();
    expect(find("[data-dms-mockup-database-json-toggle]")).toBeNull();
    expect(find("[data-dms-mockup-database-source]")).toBeNull();
  });

  it("draws the viewer's one toolbar over the explorer's diagram, scoped to the database, and none over its Data view (fails when the diagram draws a toolbar of its own, or the viewer's toolbar stays over the data)", async () => {
    await mount({ entities: ENTITIES });
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).not.toBe(
      "database",
    );

    await click(DATABASE_SEGMENT);
    await diagramReady();
    expect(all(VIEWER_TOOLBAR)).toHaveLength(1);
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).toBe("database");
    expect(find("[data-dms-canvas-fit]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.database_fit",
    );

    await click(DATA_VIEW);
    expect(find(VIEWER_TOOLBAR)).toBeNull();
    expect(find(TOOLBARS)).toBeNull();

    await click(DIAGRAM_VIEW);
    await diagramReady();
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).toBe("database");

    await click(PAGES_SEGMENT);
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).not.toBe(
      "database",
    );
  });

  it("zooms the diagram's own viewport with the toolbar's buttons (fails when the buttons keep driving the page's camera under the explorer)", async () => {
    await openExplorer({ entities: ENTITIES });
    const before = diagramView();

    await click(ZOOM_IN);

    expect(diagramView().zoom).toBeGreaterThan(before.zoom);
  });

  it("closes the explorer when the state on screen loses its data model (fails when the explorer stays over a mockup with nothing to explore)", async () => {
    await openExplorer({ entities: ENTITIES });

    await viewer().publish("state", mockupState({ pages: PAGES }));

    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(find(DATABASE_SEGMENT)?.hasAttribute("disabled")).toBe(true);
  });
});

describe("the DB explorer's diagram", () => {
  it("opens on the diagram with a node per entity and an arc per ref, labelled with the ref's column (fails when the explorer opens on the data, an entity has no node, or a ref draws no edge or another's label)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find("[data-dms-mockup-database-diagram]")).not.toBeNull();
    expect(find("[data-dms-mockup-database-data]")).toBeNull();
    expect(drawnTables()).toEqual(["customers", "orders"]);
    expect(drawnEdges()).toEqual([
      ["Edge from orders to customers", "customerId"],
    ]);
  });

  it("draws each column of a table with its type, and badges only the tenant-scoped one (fails when a column or its type is missing, or the badge is on every table)", async () => {
    await openExplorer({ entities: ENTITIES });

    const orders = find('[data-dms-mockup-database-node="orders"]');
    expect([...(orders?.querySelectorAll("li") ?? [])].map(cellsOf)).toEqual([
      ["id", "number"],
      ["customerId", "customers"],
      ["total", "price"],
      ["status", '"pending" | "in_transit" | "delivered"'],
      ["placedAt", "date"],
    ]);
    expect(orders?.textContent).toContain("Tenant-scoped");
    expect(
      find('[data-dms-mockup-database-node="customers"]')?.textContent,
    ).not.toContain("Tenant-scoped");
  });

  it("opens the table a click lands on, and closes it on a click of the canvas (fails when a click opens another table, or the canvas keeps the table open)", async () => {
    await openExplorer({ entities: ENTITIES });
    const open = () => find("[data-open]")?.dataset.dmsMockupDatabaseNode;
    expect(open()).toBeUndefined();

    await click('.vue-flow__node[data-id="orders"]');
    expect(open()).toBe("orders");

    await click('.vue-flow__node[data-id="customers"]');
    expect(open()).toBe("customers");

    await click(".vue-flow__pane");
    expect(open()).toBeUndefined();
  });

  it("names the key and relation icons in a legend (fails when the legend is not drawn)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(cellsOf(find("[data-dms-mockup-database-legend]"))).toEqual([
      "dms.mockup.database_legend_key",
      "dms.mockup.database_legend_relation",
    ]);
  });
});

describe("the DB explorer's table drawer", () => {
  it("opens a drawer of the table a double-click lands on, with its columns, types and fixture rows, and a single click opens none (fails when the drawer shows another table, opens on a single click, or lists no row)", async () => {
    await openExplorer({ entities: ENTITIES });
    expect(findInDrawers(DRAWER)).toBeNull();

    await click('.vue-flow__node[data-id="orders"]');
    expect(findInDrawers(DRAWER)).toBeNull();

    await doubleClick('.vue-flow__node[data-id="orders"]');
    expect(findInDrawers('[role="dialog"] h2')?.textContent?.trim()).toBe(
      "orders",
    );
    expect(
      findInDrawers("[data-dms-mockup-database-drawer-facts]")?.textContent,
    ).toMatch(/dms\.mockup\.database_rows 3.*dms\.mockup\.database_columns 5/s);
    expect(
      allInDrawers(COLUMN).map((column) => [
        column.dataset.dmsMockupDatabaseDrawerColumn,
        cellsOf(column).at(-1),
      ]),
    ).toEqual([
      ["id", "number"],
      ["customerId", "customers"],
      ["total", "price"],
      ["status", '"pending" | "in_transit" | "delivered"'],
      ["placedAt", "date"],
    ]);

    await clickInDrawers(ROWS_TAB);
    expect(allInDrawers(ROW).map(cellsOf)).toEqual([
      ["1042", "c1", "1240", "delivered", "2026-11-02"],
      ["1047", "c2", "860", "in_transit", "2026-11-05"],
      ["2003", "c1", "410", "pending", "2026-11-09"],
    ]);
  });

  it("opens the drawer of the table it lands on, not the one open before (fails when the drawer keeps the first table)", async () => {
    await openExplorer({ entities: ENTITIES });
    await doubleClick('.vue-flow__node[data-id="orders"]');
    await doubleClick('.vue-flow__node[data-id="customers"]');

    expect(
      allInDrawers(COLUMN).map(
        (column) => column.dataset.dmsMockupDatabaseDrawerColumn,
      ),
    ).toEqual(["id", "name", "email"]);
    expect(allInDrawers(DRAWER)).toHaveLength(1);
  });

  it("says a table with no row has none in its Rows tab (fails when the tab draws an empty grid)", async () => {
    await openExplorer({ entities: [{ ...ORDERS, rows: [] }] });

    await doubleClick('.vue-flow__node[data-id="orders"]');
    await clickInDrawers(ROWS_TAB);

    expect(
      findInDrawers("[data-dms-mockup-database-drawer-empty]")?.textContent,
    ).toContain("dms.mockup.database_no_rows");
    expect(allInDrawers(ROW)).toHaveLength(0);
  });

  it("draws a null cell as a dashed chip and a number to the right (fails when a null prints as a bare value)", async () => {
    const [first] = ORDERS.rows;
    await openExplorer({
      entities: [{ ...ORDERS, rows: [{ ...first, status: null }] }],
    });

    await doubleClick('.vue-flow__node[data-id="orders"]');
    await clickInDrawers(ROWS_TAB);

    const cells = allInDrawers(`${ROW} td`);
    expect(cells[3]?.querySelector(".border-dashed")?.textContent?.trim()).toBe(
      "null",
    );
    expect(cells[0]?.classList.contains("text-right")).toBe(true);
  });

  it("closes the drawer on Escape and leaves the explorer open, which the next Escape closes (fails when Escape closes the explorer with the drawer, or the drawer stays)", async () => {
    await openExplorer({ entities: ENTITIES });
    await doubleClick('.vue-flow__node[data-id="orders"]');

    await press("Escape");

    expect(findInDrawers(DRAWER)).toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();

    await press("Escape");

    expect(find(SELECTION)).toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();

    await press("Escape");

    expect(find("[data-dms-mockup-database]")).toBeNull();
  });

  it("closes the drawer with its ✕ and leaves the explorer open (fails when the ✕ does nothing or closes the explorer)", async () => {
    await openExplorer({ entities: ENTITIES });
    await doubleClick('.vue-flow__node[data-id="orders"]');
    expect(findInDrawers(DRAWER)).not.toBeNull();

    findInDrawers('[aria-label="dms.a11y.close"]')?.click();
    await flush();

    expect(findInDrawers(DRAWER)).toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(drawnTables()).toEqual(["customers", "orders"]);
  });

  it("follows the spec while open, and closes once its table is gone (fails when the drawer keeps the rows it opened with, or outlives its table)", async () => {
    await openExplorer({ entities: ENTITIES });
    await doubleClick('.vue-flow__node[data-id="orders"]');
    await clickInDrawers(ROWS_TAB);

    const [first] = ORDERS.rows;
    await viewer().publish(
      "state",
      mockupState({
        pages: PAGES,
        entities: [CUSTOMERS, { ...ORDERS, rows: [first] }],
      }),
    );
    expect(allInDrawers(ROW)).toHaveLength(1);

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, entities: [CUSTOMERS] }),
    );
    expect(findInDrawers(DRAWER)).toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
  });

  it("closes the drawer with the diagram, whether the data view or the Pages view replaces it (fails when the drawer outlives the diagram)", async () => {
    await openExplorer({ entities: ENTITIES });
    await doubleClick('.vue-flow__node[data-id="orders"]');
    expect(findInDrawers(DRAWER)).not.toBeNull();
    await click(DATA_VIEW);
    expect(findInDrawers(DRAWER)).toBeNull();

    await click(DIAGRAM_VIEW);
    await doubleClick('.vue-flow__node[data-id="orders"]');
    expect(findInDrawers(DRAWER)).not.toBeNull();
    await click(PAGES_SEGMENT);
    expect(findInDrawers(DRAWER)).toBeNull();
  });
});

describe("the DB explorer's data", () => {
  it("switches between the diagram and the data with its own switch, and the data opens on the table the diagram had open (fails when the switch is one way, or the data forgets the table)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');

    await click(DATA_VIEW);
    expect(find("[data-dms-mockup-database-diagram]")).toBeNull();
    expect(text("[data-dms-mockup-database-table-name]")).toBe("orders");

    await click(DIAGRAM_VIEW);
    expect(find("[data-dms-mockup-database-data]")).toBeNull();
    expect(drawnTables()).toEqual(["customers", "orders"]);
  });

  it("lists a table per entity and opens the first when none is open, then the one picked, whose columns head the grid (fails when the data opens on no table, lists another source's tables, or keeps the first's columns)", async () => {
    await openData({ entities: ENTITIES });

    expect(listedTables()).toEqual(["customers", "orders"]);
    expect(text("[data-dms-mockup-database-table-name]")).toBe("customers");
    expect(
      all("[data-dms-mockup-database-column]").map((column) =>
        column.textContent?.trim(),
      ),
    ).toEqual(["id", "name", "email"]);

    await click('[data-dms-mockup-database-table="orders"]');

    expect(text("[data-dms-mockup-database-table-name]")).toBe("orders");
    expect(
      all("[data-dms-mockup-database-column]").map(
        (column) => column.dataset.dmsMockupDatabaseColumn,
      ),
    ).toEqual(["id", "customerId", "total", "status", "placedAt"]);
    expect(rowCount()).toBe(3);
    expect(cellsOf(all("[data-dms-mockup-database-row]")[0])).toEqual([
      "1",
      "1042",
      "c1",
      "1240",
      "delivered",
      "2026-11-02",
    ]);
  });

  it("pages the rows 50 at a time: the first 50 with 1–50, then the last 10 with 51–60 and no next page, and back (fails when a page holds another count, the range or the buttons do not follow, or next stays enabled on the last page)", async () => {
    await openData({ entities: [partsOf(60)] });

    expect(rowCount()).toBe(50);
    expect(text("[data-dms-mockup-database-range]")).toBe("1–50");
    expect(
      find("[data-dms-mockup-database-previous]")?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      find("[data-dms-mockup-database-next]")?.hasAttribute("disabled"),
    ).toBe(false);

    await click("[data-dms-mockup-database-next]");

    expect(rowCount()).toBe(10);
    expect(text("[data-dms-mockup-database-range]")).toBe("51–60");
    expect(text("[data-dms-mockup-database-page-number]")).toBe("2");
    expect(
      all("[data-dms-mockup-database-row]")[0]?.textContent?.startsWith("51"),
    ).toBe(true);
    expect(
      find("[data-dms-mockup-database-next]")?.hasAttribute("disabled"),
    ).toBe(true);

    await click("[data-dms-mockup-database-previous]");

    expect(rowCount()).toBe(50);
    expect(text("[data-dms-mockup-database-range]")).toBe("1–50");
  });
});

describe("the DB explorer's data, paged and searched", () => {
  it("follows the rows per page, 25 making 1–25, and goes back to the first page (fails when the size is ignored, or the page stays past the new pages)", async () => {
    await openData({ entities: [partsOf(60)] });
    await click("[data-dms-mockup-database-next]");

    await pickSize(0);

    expect(rowCount()).toBe(25);
    expect(text("[data-dms-mockup-database-range]")).toBe("1–25");

    await click("[data-dms-mockup-database-next]");

    expect(text("[data-dms-mockup-database-range]")).toBe("26–50");
  });

  it("starts again on the first page when the search changes, even when the rows it keeps still fill a second (fails when the page stays where it was before the search)", async () => {
    await openData({ entities: [partsOf(60)] });
    await click("[data-dms-mockup-database-next]");
    expect(text("[data-dms-mockup-database-range]")).toBe("51–60");

    await typeInto("[data-dms-mockup-database-search]", "part");

    expect(text("[data-dms-mockup-database-range]")).toBe("1–50");
  });

  it("narrows the rows to the search, numbered from 1, and starts again on the first page (fails when the search is ignored, the numbers are the rows' places in the table, or the page stays where it was)", async () => {
    await openData({ entities: [partsOf(60)] });
    await click("[data-dms-mockup-database-next]");

    await typeInto("[data-dms-mockup-database-search]", "part 5");

    const matching = [5, ...Array.from({ length: 10 }, (_, at) => 50 + at)];
    expect(all("[data-dms-mockup-database-row]").map(cellsOf)).toEqual(
      matching.map((id, at) => [String(at + 1), String(id), `part ${id}`]),
    );
    expect(text("[data-dms-mockup-database-range]")).toBe("1–11");

    await typeInto("[data-dms-mockup-database-search]", "nothing like it");
    expect(rowCount()).toBe(0);
    expect(text("[data-dms-mockup-database-empty]")).toBe(
      "dms.mockup.database_no_match",
    );
  });

  it("says a table with no row has none, under its columns (fails when the grid draws no header, or says a connected database's rows are hidden)", async () => {
    await openData({ entities: [{ ...ORDERS, rows: [] }] });

    expect(text("[data-dms-mockup-database-empty]")).toBe(
      "dms.mockup.database_no_rows",
    );
    expect(all("[data-dms-mockup-database-column]")).toHaveLength(5);
  });
});

describe("the DB explorer's data bar", () => {
  it("counts the rows of the open table and lists the pages that use it, above Data alone (fails when the bar shows on the diagram, counts another entity's rows, or follows the first table instead of the one picked)", async () => {
    await openExplorer({ entities: ENTITIES });
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();

    await click(DATA_VIEW);
    expect(find("[data-dms-mockup-database-rows]")?.textContent).toContain("2");
    expect(
      all("[data-dms-mockup-database-page]").map(
        (page) => page.dataset.dmsMockupDatabasePage,
      ),
    ).toEqual(["customers"]);

    await click('[data-dms-mockup-database-table="orders"]');
    expect(find("[data-dms-mockup-database-rows]")?.textContent).toContain("3");
    expect(find("[data-dms-mockup-database-bar]")?.textContent).toContain(
      "dms.mockup.database_used_by",
    );
    expect(
      all("[data-dms-mockup-database-page]").map((page) => [
        page.dataset.dmsMockupDatabasePage,
        page.textContent?.trim(),
      ]),
    ).toEqual([
      ["orders", "Orders"],
      ["dashboard", "Dashboard"],
    ]);

    await click(DIAGRAM_VIEW);
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();
  });

  it("opens a page of the list in the viewer and closes the explorer (fails when the page is not opened, or the explorer stays over it)", async () => {
    await openData({ entities: ENTITIES });
    await click('[data-dms-mockup-database-table="orders"]');

    await click("[data-dms-mockup-database-page=dashboard]");

    expect(runtime().pushes.at(-1)).toEqual({
      name: "demo",
      page: "dashboard",
    });
    expect(find("[data-dms-mockup-database]")).toBeNull();
  });

  it("lists no page for an entity no fixture points to, and still counts its rows (fails when an empty list prints the heading)", async () => {
    await openData({
      entities: [{ ...ORDERS, pages: [], rows: [] }],
    });

    expect(find("[data-dms-mockup-database-rows]")?.textContent).toContain("0");
    expect(find("[data-dms-mockup-database-bar]")?.textContent).not.toContain(
      "dms.mockup.database_used_by",
    );
    expect(find("[data-dms-mockup-database-page]")).toBeNull();
  });
});

describe("the keyboard under the DB explorer", () => {
  it("keeps the page's keys from the page behind it, and Escape closes it (fails when C arms the Comment tool under the explorer, or Escape does not close it)", async () => {
    await openExplorer({ entities: ENTITIES });
    const comment = () =>
      find("[data-dms-mockup-comment]")?.getAttribute("aria-pressed");

    await press("c");
    await press("Escape");
    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(comment()).toBe("false");

    await press("c");
    expect(comment()).toBe("true");
  });
});
