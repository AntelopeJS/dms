import { expect } from "chai";
import { AddQuery, SetPageBlocks } from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  editByHand,
  MODEL_FILE,
  PAGE,
  queryAsRead,
  queryNamed,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";

const PAID = '.filter((row) => row.key("status").eq("paid"))';

let app: Fixture;

describe("a model method a developer edits after the builder wrote it: a read that answered the text the builder last wrote would make the next save erase the edit", () => {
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
    editByHand(
      app,
      MODEL_FILE,
      "this.table.count()",
      `this.table${PAID}.count()`,
    );
  });

  after(() => destroyFixture());

  it("reports the filter the developer added", async () => {
    expect((await queryNamed("orders")).params).to.deep.equal({
      where: [{ field: "status", op: "eq", value: "paid" }],
    });
  });

  it("keeps the filter when an editor saves the page as it read it", async function () {
    this.timeout(60_000);
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [],
        queries: [await queryAsRead("orders")],
      }),
      "SetPageBlocks",
    );

    expect(app.read(MODEL_FILE)).to.contain('row.key("status").eq("paid")');
  });
});
