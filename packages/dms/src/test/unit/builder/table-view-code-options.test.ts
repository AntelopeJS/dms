import { expect } from "chai";
import {
  ConfigureBlock,
  ConfigureTableView,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  configure,
  editOrdersPage,
  freshMappedApp,
  installShopCatalog,
  ordersPage,
  pageSource,
  refusal,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { OP_TIMEOUT } from "./mapped-database";

/** Sets `options` on the orders table, then rewrites the `literal` it holds as code that holds the same value. */
async function writeInCode(
  options: Parameters<typeof ConfigureBlock>[1],
  literal: string,
): Promise<void> {
  expectOk(
    await ConfigureBlock(`${(await ordersPage()).ref}#table`, options),
    "ConfigureBlock",
  );
  await editOrdersPage((text) =>
    text.replace(literal, `[${literal}].join("")`),
  );
}

async function refused(
  settings: Parameters<typeof ConfigureTableView>[1],
): Promise<string> {
  return refusal(await ConfigureTableView((await ordersPage()).ref, settings));
}

describe("setting displays on a table whose display options are written in code", function () {
  this.timeout(OP_TIMEOUT);

  before(installShopCatalog);

  beforeEach(freshMappedApp);

  after(removeShopCatalog);

  it("refuses a kanban change, naming the kanban, instead of dropping its code", async () => {
    await writeInCode(
      { kanban: { groupByField: "status", columnMaxHeight: "32rem" } },
      '"32rem"',
    );
    expect(await refused({ kanban: { groupBy: "status", draggable: false } }))
      .to.include("/kanban")
      .and.include("kanban option");
    expect(await pageSource()).to.include(
      'columnMaxHeight: ["32rem"].join("")',
    );
  });

  it("refuses a grouped change, naming the grouped display, instead of dropping its code", async () => {
    await writeInCode(
      { grouped: { groupByField: "status", pinnedLabel: "Waiting" } },
      '"Waiting"',
    );
    expect(await refused({ grouped: { groupBy: "status", count: true } }))
      .to.include("/grouped")
      .and.include("grouped option");
    expect(await pageSource()).to.include('pinnedLabel: ["Waiting"].join("")');
  });

  it("refuses new card fields, naming the card, instead of dropping its code", async () => {
    await writeInCode(
      {
        displays: [{ id: "table" }, { id: "cards" }],
        card: { fields: ["status"], minWidth: "16rem" },
      },
      '"16rem"',
    );
    expect(await refused({ cards: { fields: ["channel"] } }))
      .to.include("/cards/fields")
      .and.include("card option");
    expect(await pageSource()).to.include('minWidth: ["16rem"].join("")');
  });

  it("refuses footer figures, naming the footer, instead of dropping its code", async () => {
    await writeInCode({ footer: { countLabel: "orders" } }, '"orders"');
    expect(
      await refused({
        footer: { summary: [{ label: "Orders", op: "count" }] },
      }),
    )
      .to.include('"/footer"')
      .and.include("footer option");
  });

  it("keeps a kanban written in code as the default display", async () => {
    await writeInCode(
      {
        kanban: { groupByField: "status", columnMaxHeight: "32rem" },
        defaultDisplay: "kanban",
      },
      '"32rem"',
    );
    const result = await configure({ views: null });
    expect(result.warnings ?? []).to.deep.equal([]);
    expect(await pageSource()).to.include('defaultDisplay: "kanban"');
  });

  it("removes a kanban written in code with null", async () => {
    await writeInCode(
      { kanban: { groupByField: "status", columnMaxHeight: "32rem" } },
      '"32rem"',
    );
    await configure({ kanban: null });
    expect(await pageSource()).to.not.include("kanban");
  });
});
