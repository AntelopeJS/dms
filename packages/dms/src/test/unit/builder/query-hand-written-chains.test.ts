import { expect } from "chai";
import { AddQuery, ConfigureQuery } from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  editByHand,
  MODEL_FILE,
  PAGE,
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
});
