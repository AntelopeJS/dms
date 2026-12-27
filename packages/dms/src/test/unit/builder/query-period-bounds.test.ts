import { expect } from "chai";
import type { AddQueryInput } from "@antelopejs/interface-dms-builder";
import { AddQuery } from "../../../implementations/dms-builder";
import { runPlanPreview } from "../../../implementations/dms-builder/engine";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import {
  PAGE,
  PAGE_FILE,
  queryShop,
  snapshotQueryShop,
} from "./helpers/query-shop";
import { rowTable } from "./helpers/row-table";

const EARLIEST = 'new Date("0001-01-01T00:00:00.000Z")';
const LATEST = 'new Date("9999-12-31T23:59:59.999Z")';
const FROM = {
  field: "createdAt",
  op: "ge",
  value: { $param: { name: "from" } },
};
const TO = { field: "createdAt", op: "le", value: { $param: { name: "to" } } };

let app: Fixture;

function comparing(where: (typeof FROM)[]): AddQueryInput {
  return {
    name: "orders",
    resource: "order",
    template: "count",
    compare: true,
    params: { where },
  };
}

describe("the period a query binds, whatever order its filters come in: paired by position, an upper bound written first is read as the start of the period, and the page counts nothing", () => {
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop();
  });

  beforeEach(() => {
    app = queryShop();
  });

  after(() => destroyFixture());

  it("leaves the end open when the request omits an upper bound written first", async function () {
    this.timeout(60_000);
    expectOk(await AddQuery(PAGE, comparing([TO, FROM])), "AddQuery");

    expect(app.read(PAGE_FILE)).to.contain(
      `await model.orders(to === undefined ? ${LATEST} : new Date(String(to)), from === undefined ? ${EARLIEST} : new Date(String(from))).run()`,
    );
  });

  it("ends the preceding period on compareTo when the upper bound is written first", async function () {
    this.timeout(60_000);
    expectOk(await AddQuery(PAGE, comparing([TO, FROM])), "AddQuery");

    expect(app.read(PAGE_FILE)).to.contain(
      "await model.orders(new Date(String(compareTo)), new Date(String(compareFrom))).run()",
    );
  });

  it("opens both of two lower bounds on the past, and compares no period", async function () {
    this.timeout(60_000);
    const since = { ...FROM, op: "gt", value: { $param: { name: "since" } } };
    expectOk(await AddQuery(PAGE, comparing([FROM, since])), "AddQuery");

    const page = app.read(PAGE_FILE);
    expect(page).to.contain(`since === undefined ? ${EARLIEST}`);
    expect(page).to.not.contain("compareFrom");
  });

  it("previews the preceding period the route would answer", async () => {
    const previewed = expectOk(
      await runPlanPreview(
        rowTable([
          { createdAt: new Date("2026-01-10") },
          { createdAt: new Date("2026-02-10") },
          { createdAt: new Date("2026-03-10") },
        ]),
        {
          query: comparing([TO, FROM]),
          args: {
            from: "2026-03-01",
            to: "2026-03-31",
            compareFrom: "2026-01-01",
            compareTo: "2026-02-28",
          },
        },
        [{ name: "createdAt", dataType: { $dataType: "date" } }],
      ),
      "runPlanPreview",
    );

    expect(previewed.body).to.include({ value: 1, previousValue: 2 });
  });
});
