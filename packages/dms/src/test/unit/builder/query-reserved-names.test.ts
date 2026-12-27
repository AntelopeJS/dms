import { expect } from "chai";
import { AddQuery } from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  MODEL_FILE,
  PAGE,
  queryNamed,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";

let app: Fixture;

/** Counts the orders whose `field` is the value the request gives as `name`. */
function boundOn(field: string, name = "v") {
  return {
    where: [{ field, op: "eq", value: { $param: { name, in: "query" } } }],
  };
}

function addBoundOn(field: string, name?: string) {
  return AddQuery(PAGE, {
    name: "orders",
    resource: "order",
    template: "count",
    params: boundOn(field, name),
  });
}

describe("a bound filter whose field or request parameter has a name the generated code cannot give a variable: used as it is, the filter compares the row with itself or the file no longer parses", () => {
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop(["row"]);
  });

  beforeEach(() => {
    app = queryShop();
  });

  after(() => destroyFixture());

  it("compares a field named row with the value of the request, not with the row", async function () {
    this.timeout(60_000);
    expectOk(await addBoundOn("row"), "AddQuery");

    expect(app.read(MODEL_FILE)).to.not.contain('row.key("row").eq(row)');
    expect((await queryNamed("orders")).params).to.deep.equal(boundOn("row"));
  });
});
