// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";
import {
  all,
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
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
import { mockupState } from "./helpers/mockup-runtime";

const RIGHT = '[data-dms-drawer="right"]';
const DRAWER = "[data-dms-mockup-database-inspector]";
const TITLE = "[data-dms-mockup-inspector-title]";
const INSPECTOR_EMPTY = "[data-dms-mockup-database-inspector-empty]";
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

describe("the DB explorer's table inspector", () => {
  it("lists the columns, types and fixture rows of the table a click lands on in the right panel, titled with its name, with no overlay drawer (fails when the panel shows another table, waits for a double-click, or lists no row)", async () => {
    await openExplorer({ entities: ENTITIES });
    expect(find(`${RIGHT} ${DRAWER}`)).not.toBeNull();

    await click('.vue-flow__node[data-id="orders"]');
    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("orders");
    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(
      find(`${RIGHT} [data-dms-mockup-database-drawer-facts]`)?.textContent,
    ).toMatch(/dms\.mockup\.database_rows 3.*dms\.mockup\.database_columns 5/s);
    expect(
      all(`${RIGHT} ${COLUMN}`).map((column) => [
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

    await click(`${RIGHT} ${ROWS_TAB}`);
    expect(all(`${RIGHT} ${ROW}`).map(cellsOf)).toEqual([
      ["1042", "c1", "1240", "delivered", "2026-11-02"],
      ["1047", "c2", "860", "in_transit", "2026-11-05"],
      ["2003", "c1", "410", "pending", "2026-11-09"],
    ]);
  });

  it("says nothing is selected until a table is, and again once the canvas is clicked (fails when the panel stays empty after a click, keeps the last table after a click of the canvas, or draws no empty state)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)?.textContent).toContain(
      "dms.mockup.database_inspector_empty_title",
    );
    expect(find(`${RIGHT} [data-dms-mockup-database-drawer-facts]`)).toBeNull();
    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe(
      "dms.mockup.database_inspector_empty_title",
    );

    await click('.vue-flow__node[data-id="orders"]');
    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)).toBeNull();

    await click(".vue-flow__pane");
    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)).not.toBeNull();
    expect(find(`${RIGHT} [data-dms-mockup-database-drawer-facts]`)).toBeNull();
  });

  it("shows the table of the last click, on the Columns tab, not the one picked before (fails when the panel keeps the first table or the Rows tab of the first)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');
    await click(`${RIGHT} ${ROWS_TAB}`);
    await click('.vue-flow__node[data-id="customers"]');

    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("customers");
    expect(
      all(`${RIGHT} ${COLUMN}`).map(
        (column) => column.dataset.dmsMockupDatabaseDrawerColumn,
      ),
    ).toEqual(["id", "name", "email"]);
    expect(all(`${RIGHT} ${DRAWER}`)).toHaveLength(1);
  });

  it("unfolds the folded right panel on a double-click of a table, and leaves it folded on a single click (fails when a double-click selects the table behind a rail, or a single click opens the panel)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click(`${RIGHT} [data-dms-mockup-panel-close="right"]`);
    expect(find(RIGHT)).toBeNull();
    expect(find('[data-dms-drawer-rail="right"]')).not.toBeNull();

    await click('.vue-flow__node[data-id="orders"]');
    expect(find(RIGHT)).toBeNull();

    await doubleClick('.vue-flow__node[data-id="customers"]');
    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("customers");
  });

  it("says a table with no row has none in its Rows tab (fails when the tab draws an empty grid)", async () => {
    await openExplorer({ entities: [{ ...ORDERS, rows: [] }] });

    await click('.vue-flow__node[data-id="orders"]');
    await click(`${RIGHT} ${ROWS_TAB}`);

    expect(
      find(`${RIGHT} [data-dms-mockup-database-drawer-empty]`)?.textContent,
    ).toContain("dms.mockup.database_no_rows");
    expect(all(ROW)).toHaveLength(0);
  });

  it("draws a null cell as a dashed chip and a number to the right (fails when a null prints as a bare value)", async () => {
    const [first] = ORDERS.rows;
    await openExplorer({
      entities: [{ ...ORDERS, rows: [{ ...first, status: null }] }],
    });

    await click('.vue-flow__node[data-id="orders"]');
    await click(`${RIGHT} ${ROWS_TAB}`);

    const cells = all(`${RIGHT} ${ROW} td`);
    expect(cells[3]?.querySelector(".border-dashed")?.textContent?.trim()).toBe(
      "null",
    );
    expect(cells[0]?.classList.contains("text-right")).toBe(true);
  });
});

describe("the DB explorer's table inspector as a panel", () => {
  it("clears the selection on Escape and leaves the explorer open, which the next Escape closes (fails when Escape closes the explorer with the selection, or the table stays shown)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');
    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("orders");

    await press("Escape");

    expect(find(SELECTION)).toBeNull();
    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)).not.toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();

    await press("Escape");

    expect(find("[data-dms-mockup-database]")).toBeNull();
  });

  it("folds on a click of its rail and leaves the explorer and the selected table open (fails when the rail closes the explorer or drops the selection)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');

    await click(`${RIGHT} [data-dms-mockup-panel-close="right"]`);

    expect(find(RIGHT)).toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(find("[data-open]")?.dataset.dmsMockupDatabaseNode).toBe("orders");

    await click('[data-dms-mockup-panel-open="right"]');
    expect(find(`${RIGHT} ${TITLE}`)?.textContent?.trim()).toBe("orders");
  });

  it("follows the spec while open, and says nothing is selected once its table is gone (fails when the panel keeps the rows it opened with, or outlives its table)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');
    await click(`${RIGHT} ${ROWS_TAB}`);

    const [first] = ORDERS.rows;
    await viewer().publish(
      "state",
      mockupState({
        pages: PAGES,
        entities: [CUSTOMERS, { ...ORDERS, rows: [first] }],
      }),
    );
    expect(all(`${RIGHT} ${ROW}`)).toHaveLength(1);

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, entities: [CUSTOMERS] }),
    );
    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)).not.toBeNull();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
  });

  it("leaves the right panel with the diagram, to the Data view and to the Pages view (fails when the table inspector stays over the data or the page's inspector)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');
    expect(find(DRAWER)).not.toBeNull();
    await click(DATA_VIEW);
    expect(find(DRAWER)).toBeNull();
    expect(find(RIGHT)).toBeNull();

    await click(DIAGRAM_VIEW);
    expect(find(`${RIGHT} ${DRAWER}`)).not.toBeNull();
    await click(PAGES_SEGMENT);
    expect(find(DRAWER)).toBeNull();
  });

  it("gives the right panel to the history while it is open (fails when the table inspector keeps the panel from the history)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');

    await click("[data-dms-mockup-history]");

    expect(find(`${RIGHT} [data-dms-mockup-history-panel]`)).not.toBeNull();
    expect(find(DRAWER)).toBeNull();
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
