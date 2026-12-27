import { expect } from "chai";
import {
  AddQuery,
  ConfigureQuery,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  editByHand,
  MODEL_FILE,
  PAGE,
  queryAsRead,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";

let app: Fixture;

describe("a chain a developer wrote that a template cannot express: read as the nearest thing one can, a save that does not touch the calculation changes it or is refused", () => {
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop();
  });

  beforeEach(async function () {
    this.timeout(60_000);
    app = queryShop();
    expectOk(
      await AddQuery(PAGE, {
        name: "orders",
        resource: "order",
        template: "count",
      }),
      "AddQuery",
    );
  });

  after(() => destroyFixture());

  it("leaves a date written as year, month and day alone", async function () {
    this.timeout(60_000);
    const since = 'row.key("createdAt").ge(new Date(2026, 0, 1))';
    editByHand(
      app,
      MODEL_FILE,
      "this.table",
      `this.table.filter((row) => ${since})`,
    );

    const result = await ConfigureQuery(`${PAGE}@orders`, {
      endpoint: "/stats/moved",
    });

    expect(app.read(MODEL_FILE)).to.contain(since);
    expect(result).to.have.nested.property("error.code", "opaque_target");
  });

  it("saves a page whose query compares with null, and leaves the comparison alone", async function () {
    this.timeout(60_000);
    const known = 'row.key("status").ne(null)';
    editByHand(
      app,
      MODEL_FILE,
      "declare status: string;",
      "declare status: string | null;",
    );
    editByHand(
      app,
      MODEL_FILE,
      "this.table",
      `this.table.filter((row) => ${known})`,
    );

    const result = await SetPageBlocks(PAGE, {
      blocks: [],
      queries: [await queryAsRead("orders")],
    });

    expect(result).to.have.property("ok", true);
    expect(result).to.have.nested.property("warnings[0].code", "query_opaque");
    expect(app.read(MODEL_FILE)).to.contain(known);
  });

  it("does not choose which groups a limit without an order keeps", async function () {
    this.timeout(60_000);
    expectOk(
      await AddQuery(PAGE, {
        name: "statuses",
        resource: "order",
        template: "series",
        params: { groupBy: "status", limit: 3 },
      }),
      "AddQuery",
    );
    editByHand(app, MODEL_FILE, '.orderBy("x", "asc")', "");

    const result = await ConfigureQuery(`${PAGE}@statuses`, {
      endpoint: "/stats/moved",
    });

    expect(app.read(MODEL_FILE)).to.not.contain("orderBy");
    expect(result).to.have.nested.property("error.code", "opaque_target");
  });
});
