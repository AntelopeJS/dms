import { expect } from "chai";
import {
  AddQuery,
  ConfigureQuery,
  CreatePage,
} from "../../../implementations/dms-builder";
import { destroyFixture, expectOk } from "./harness";
import {
  PAGE,
  queryNamed,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";

const SECOND_PAGE = "/shop/second";

/** Counts the orders whose `field` is the value the request gives as `v`. */
function boundOn(field: string) {
  return {
    where: [{ field, op: "eq", value: { $param: { name: "v", in: "query" } } }],
  };
}

function regionIs(value: string) {
  return { where: [{ field: "region", op: "eq", value }] };
}

function orders(params: ReturnType<typeof boundOn | typeof regionIs>) {
  return { name: "orders", resource: "order", template: "count", params };
}

describe("two calculations that differ only inside a string, the name of a field or the text compared: taken for one, an edit answers ok and changes nothing, and a second page serves the first page's figure", () => {
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop();
  });

  beforeEach(() => queryShop());

  after(() => destroyFixture());

  it("filters on the other field once a bound query is configured to", async function () {
    this.timeout(60_000);
    expectOk(await AddQuery(PAGE, orders(boundOn("status"))), "AddQuery");
    expectOk(
      await ConfigureQuery(`${PAGE}@orders`, { params: boundOn("region") }),
      "ConfigureQuery",
    );

    expect((await queryNamed("orders")).params).to.deep.equal(
      boundOn("region"),
    );
  });

  it("compares the new text when only its spacing around a dot changes", async function () {
    this.timeout(60_000);
    expectOk(await AddQuery(PAGE, orders(regionIs("St.Gallen"))), "AddQuery");
    expectOk(
      await ConfigureQuery(`${PAGE}@orders`, {
        params: regionIs("St. Gallen"),
      }),
      "ConfigureQuery",
    );

    expect((await queryNamed("orders")).params).to.deep.equal(
      regionIs("St. Gallen"),
    );
  });

  it("gives a query of the same name on another page its own calculation", async function () {
    this.timeout(60_000);
    expectOk(
      await CreatePage({
        name: "second",
        displayName: "Second",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    expectOk(await AddQuery(PAGE, orders(boundOn("status"))), "AddQuery");
    expectOk(
      await AddQuery(SECOND_PAGE, orders(boundOn("region"))),
      "AddQuery on the second page",
    );

    expect((await queryNamed("orders", SECOND_PAGE)).params).to.deep.equal(
      boundOn("region"),
    );
    expect((await queryNamed("orders")).params).to.deep.equal(
      boundOn("status"),
    );
  });
});
