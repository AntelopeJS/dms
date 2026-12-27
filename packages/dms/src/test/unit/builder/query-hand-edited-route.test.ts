import { expect } from "chai";
import {
  AddQuery,
  ConfigureQuery,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  editByHand,
  PAGE,
  PAGE_FILE,
  queryAsRead,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";

const PERIOD = [
  { field: "createdAt", op: "ge", value: { $param: { name: "from" } } },
  { field: "createdAt", op: "le", value: { $param: { name: "to" } } },
];
const BY_STATUS = { op: "sum", field: "amount", groupBy: "status" };

let app: Fixture;

/** A card over the amount of each status, whose legend the developer renamed. */
async function renamedCard(): Promise<void> {
  expectOk(
    await AddQuery(PAGE, {
      name: "revenue",
      resource: "order",
      template: "series",
      params: BY_STATUS,
      response: "card",
    }),
    "AddQuery",
  );
  editByHand(app, PAGE_FILE, 'label: "Amount"', 'label: "Net revenue"');
}

function keepsTheLabel(): void {
  it("keeps the name of the series when another parameter changes", async function () {
    this.timeout(60_000);
    await renamedCard();
    expectOk(
      await ConfigureQuery(`${PAGE}@revenue`, {
        params: { ...BY_STATUS, groupBy: "region" },
      }),
      "ConfigureQuery",
    );

    expect(app.read(PAGE_FILE)).to.contain('label: "Net revenue"');
  });

  it("keeps the name of the series when an editor saves the page as it read it", async function () {
    this.timeout(60_000);
    await renamedCard();
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [],
        queries: [await queryAsRead("revenue")],
      }),
      "SetPageBlocks",
    );

    expect(app.read(PAGE_FILE)).to.contain('label: "Net revenue"');
  });

  it("names the series after the new field once it measures another", async function () {
    this.timeout(60_000);
    await renamedCard();
    expectOk(
      await ConfigureQuery(`${PAGE}@revenue`, {
        params: { ...BY_STATUS, field: "tax" },
      }),
      "ConfigureQuery",
    );

    expect(app.read(PAGE_FILE)).to.contain('label: "Tax"');
  });
}

function leavesOtherCodeAlone(): void {
  it("leaves a route alone whose period starts on a day its developer chose", async function () {
    this.timeout(60_000);
    expectOk(
      await AddQuery(PAGE, {
        name: "orders",
        resource: "order",
        template: "count",
        params: { where: PERIOD },
      }),
      "AddQuery",
    );
    editByHand(
      app,
      PAGE_FILE,
      "0001-01-01T00:00:00.000Z",
      "2024-01-01T00:00:00.000Z",
    );

    const result = await ConfigureQuery(`${PAGE}@orders`, {
      endpoint: "/stats/moved",
    });

    expect(app.read(PAGE_FILE)).to.contain("2024-01-01T00:00:00.000Z");
    expect(result).to.have.nested.property("error.code", "opaque_target");
  });

  it("leaves a route alone that compares with another calculation", async function () {
    this.timeout(60_000);
    expectOk(
      await AddQuery(PAGE, {
        name: "paid",
        resource: "order",
        template: "count",
        params: { where: [{ field: "status", op: "eq", value: "paid" }] },
      }),
      "AddQuery",
    );
    expectOk(
      await AddQuery(PAGE, {
        name: "orders",
        resource: "order",
        template: "count",
        compare: true,
        params: { where: PERIOD },
      }),
      "AddQuery",
    );
    const previous = "previous: await model.paid().run()";
    app.write(
      PAGE_FILE,
      app.read(PAGE_FILE).replace(/previous: [^}]*?(?= \}\);)/, previous),
    );
    expect(app.read(PAGE_FILE), "the edit applied").to.contain(previous);

    const result = await ConfigureQuery(`${PAGE}@orders`, {
      endpoint: "/stats/moved",
    });

    expect(app.read(PAGE_FILE)).to.contain(previous);
    expect(result).to.have.nested.property("error.code", "opaque_target");
  });
}

describe("what a developer changed in a query's route: rewritten from the query's parameters alone, the route loses the change without a word", () => {
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop();
  });

  beforeEach(() => {
    app = queryShop();
  });

  after(() => destroyFixture());

  keepsTheLabel();
  leavesOtherCodeAlone();
});
