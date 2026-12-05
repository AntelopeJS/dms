// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";
import {
  all,
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
  drawnEdges,
  drawnTables,
  ENTITIES,
  find,
  handlesOf,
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
  answerDatabase,
  cellsOf,
  AWKWARD,
} from "./helpers/mockup-database";
import { mockupState } from "./helpers/mockup-runtime";
import {
  layOutTables,
  relationEdges,
} from "../layers/dms-ui/app/entries/utils/mockupDiagram";

/** The viewer's own toolbar: the diagram of the explorer draws the shared one too, which stays while the explorer shows. */
const VIEWER_TOOLBAR = "[data-dms-mockup-zoom-scope]";

afterEach(unmount);

describe("the Pages / Database switch of the top bar", () => {
  it("enables the Database segment while the state has entities or a connection, and disables it otherwise (fails when it is enabled for a mockup with no data model, or disabled for a connection with no entities)", async () => {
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
    expect(find(DATABASE_SEGMENT)?.hasAttribute("disabled")).toBe(false);
  });

  it("opens the explorer over the canvas on Database and closes it on Pages, and the explorer's own ✕ closes it too (fails when Pages does not close it, or the segment stays on Database after the ✕)", async () => {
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
    await click("[data-dms-mockup-database-close]");
    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(find(PAGES_SEGMENT)?.getAttribute("aria-checked")).toBe("true");
  });

  it("hides the viewer toolbar while the explorer shows, and brings it back with the pages (fails when the viewer toolbar floats over the explorer)", async () => {
    await mount({ entities: ENTITIES });
    expect(find(VIEWER_TOOLBAR)).not.toBeNull();

    await click(DATABASE_SEGMENT);
    expect(find(VIEWER_TOOLBAR)).toBeNull();
    expect(find("[data-dms-canvas-toolbar]")).not.toBeNull();

    await click(PAGES_SEGMENT);
    expect(find(VIEWER_TOOLBAR)).not.toBeNull();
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

  it("draws every handle its edges name, a key's target handles, the source handles of a column with a target, key or not, and a node's, so no edge hangs loose (fails when a node lacks a handle an edge ties to, which VueFlow answers by not drawing the edge)", async () => {
    await mount({ connection: "crm" });
    answerDatabase(async () => ({ tables: AWKWARD }));
    await click(DATABASE_SEGMENT);

    const edges = relationEdges(AWKWARD, layOutTables(AWKWARD));
    expect(edges.map((edge) => edge.id)).toEqual([
      "post_tags.tag",
      "nodes.parent",
      "node_details.node",
    ]);
    for (const edge of edges) {
      expect(handlesOf(edge.source)).toContain(edge.sourceHandle);
      expect(handlesOf(edge.target)).toContain(edge.targetHandle);
    }
    expect(drawnEdges()).toHaveLength(3);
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

describe("the DB explorer's JSON", () => {
  it("prints the spec's entities as spec.json writes them, pretty-printed and read-only, with no explorer (fails when the JSON is the state's flat list, not indented, or an editable field)", async () => {
    await openExplorer({ entities: [CUSTOMERS] });

    await click("[data-dms-mockup-database-json-toggle]");
    expect(
      find("[data-dms-mockup-database-json-toggle]")?.getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    const json = find("[data-dms-mockup-database-json]");
    expect(json?.tagName).toBe("PRE");
    expect(json?.textContent).toBe(
      JSON.stringify(
        {
          customers: {
            fields: {
              id: { type: "string" },
              name: { type: "string" },
              email: { type: "email" },
            },
          },
        },
        null,
        2,
      ),
    );
    expect(find("[data-dms-mockup-database-diagram]")).toBeNull();
    expect(
      viewer().host.querySelector(
        "[data-dms-mockup-database] textarea, [data-dms-mockup-database] input",
      ),
    ).toBeNull();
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
