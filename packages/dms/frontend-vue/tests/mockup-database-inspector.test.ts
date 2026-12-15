// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";
import {
  all,
  click,
  DATA_VIEW,
  DIAGRAM_VIEW,
  doubleClick,
  ENTITIES,
  find,
  openExplorer,
  PAGES,
  PAGES_SEGMENT,
  press,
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

  it("says nothing is selected until a table is, and again once the canvas is clicked (fails when the panel stays empty after a click, keeps the last table after a click of the canvas, draws no empty state, or titles the empty panel too)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find(`${RIGHT} ${INSPECTOR_EMPTY}`)?.textContent).toContain(
      "dms.mockup.database_inspector_empty_title",
    );
    expect(find(`${RIGHT} [data-dms-mockup-database-drawer-facts]`)).toBeNull();
    expect(find(`${RIGHT} ${TITLE}`)).toBeNull();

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

  it("floats the history over the canvas while it is open, and leaves the right panel to the table inspector (fails when the history takes the right panel from the table inspector)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');

    await click("[data-dms-mockup-history]");

    expect(
      find('[data-dms-floating-panel="right"] [data-dms-mockup-history-panel]'),
    ).toBeNull();
    expect(
      find('[data-dms-floating-panel="right"][data-dms-mockup-history-panel]'),
    ).not.toBeNull();
    expect(find(`${RIGHT} [data-dms-mockup-history-panel]`)).toBeNull();
    expect(find(`${RIGHT} ${DRAWER}`)).not.toBeNull();
  });

  it("names the selected table on the right rail, in capitals (fails when the rail keeps the bare inspector name over a selected table)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');

    expect(
      find(`${RIGHT} [data-dms-drawer-rail-label]`)?.textContent?.trim(),
    ).toBe("DMS.MOCKUP.INSPECTOR_NAMED ORDERS");
  });
});
