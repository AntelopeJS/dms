import { expect } from "chai";
import {
  ConfigureBlock,
  ConfigureTableView,
} from "../../../implementations/dms-builder";
import {
  configure,
  editOrdersPage,
  freshMappedApp,
  ordersPage,
  pageSource,
  refusal,
  setOnTable,
  useShopCatalog,
} from "./helpers/table-view-shop";

/**
 * Sets `options` on the orders table, then rewrites the value after `key: ` as code that holds
 * the same value, and answers that code as the page source shows it.
 */
async function writeInCode(
  options: Parameters<typeof ConfigureBlock>[1],
  key: string,
  literal: string,
): Promise<string> {
  await setOnTable(options);
  const code = `${key}: [${literal}].join("")`;
  await editOrdersPage((text) => text.replace(`${key}: ${literal}`, code));
  return code;
}

async function refused(
  settings: Parameters<typeof ConfigureTableView>[1],
): Promise<string> {
  return refusal(await ConfigureTableView((await ordersPage()).ref, settings));
}

const CODE_KANBAN = {
  kanban: { groupByField: "status", columnMaxHeight: "32rem" },
};
const CODE_GROUPED = {
  grouped: { groupByField: "status", pinnedLabel: "Waiting" },
};
const writeCodeFooter = () =>
  writeInCode({ footer: { countLabel: "orders" } }, "countLabel", '"orders"');

describe("setting displays on a table whose display options are written in code", function () {
  useShopCatalog(this, freshMappedApp);

  it("refuses a kanban change, naming the kanban, instead of dropping its code", async () => {
    const code = await writeInCode(CODE_KANBAN, "columnMaxHeight", '"32rem"');
    expect(await refused({ kanban: { groupBy: "status", draggable: false } }))
      .to.include('"/kanban"')
      .and.include("kanban option");
    expect(await pageSource()).to.include(code);
  });

  it("refuses a grouped change, naming the grouped display, instead of dropping its code", async () => {
    const code = await writeInCode(CODE_GROUPED, "pinnedLabel", '"Waiting"');
    expect(await refused({ grouped: { groupBy: "status", count: true } }))
      .to.include('"/grouped"')
      .and.include("grouped option");
    expect(await pageSource()).to.include(code);
  });

  it("refuses new card fields, naming the card, instead of dropping its code", async () => {
    const code = await writeInCode(
      {
        displays: [{ id: "table" }, { id: "cards" }],
        card: { fields: ["status"], minWidth: "16rem" },
      },
      "minWidth",
      '"16rem"',
    );
    expect(await refused({ cards: { fields: ["channel"] } }))
      .to.include('"/cards/fields"')
      .and.include("card option");
    expect(await pageSource()).to.include(code);
  });

  it("refuses to change or stop offering cards when the displays are code, and keeps cards as their default", async () => {
    const code = await writeInCode(
      { displays: [{ id: "table" }, { id: "cards" }], defaultDisplay: "cards" },
      "id",
      '"table"',
    );
    for (const cards of [{ fields: ["status"] }, null]) {
      expect(await refused({ cards }))
        .to.include('"/cards"')
        .and.include("displays option");
    }
    const result = await configure({ views: null });
    expect(result.warnings ?? []).to.deep.equal([]);
    const source = await pageSource();
    expect(source).to.include(code);
    expect(source).to.include('defaultDisplay: "cards"');
  });

  it("refuses footer figures, naming the footer, instead of dropping its code", async () => {
    const code = await writeCodeFooter();
    expect(
      await refused({
        footer: { summary: [{ label: "Orders", op: "count" }] },
      }),
    )
      .to.include('"/footer"')
      .and.include("footer option");
    expect(await pageSource()).to.include(code);
  });

  it("keeps a kanban and a grouped display written in code as the default display", async () => {
    for (const [options, key, literal, display] of [
      [CODE_KANBAN, "columnMaxHeight", '"32rem"', "kanban"],
      [CODE_GROUPED, "pinnedLabel", '"Waiting"', "grouped"],
    ] as const) {
      await writeInCode({ ...options, defaultDisplay: display }, key, literal);
      const result = await configure({ views: null });
      expect(result.warnings ?? [], display).to.deep.equal([]);
      expect(await pageSource()).to.include(`defaultDisplay: "${display}"`);
    }
  });

  it("removes a kanban, a grouped display and a footer written in code with null", async () => {
    await writeInCode(CODE_KANBAN, "columnMaxHeight", '"32rem"');
    await writeInCode(CODE_GROUPED, "pinnedLabel", '"Waiting"');
    await writeCodeFooter();
    await configure({ kanban: null, grouped: null, footer: null });
    const source = await pageSource();
    for (const option of ["kanban", "grouped", "footer"]) {
      expect(source).to.not.include(`${option}:`);
    }
  });
});
