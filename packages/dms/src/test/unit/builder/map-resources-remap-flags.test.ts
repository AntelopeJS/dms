import { expect } from "chai";
import { MapResources } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  freshApp,
  installShopCatalog,
  ordersFlag,
  ordersInput,
  pageSource,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { OP_TIMEOUT } from "./mapped-database";

describe("a remap that leaves out the tabs and options its page holds: one that writes the columns without what those options need drops the tabs and leaves views the page refuses to load with", function () {
  this.timeout(OP_TIMEOUT);

  before(installShopCatalog);

  beforeEach(freshApp);

  after(removeShopCatalog);

  it("lets the table filter and sort the columns its tabs, views and grouping use when a remap leaves them out", async () => {
    expectOk(
      await MapResources(
        ordersInput({
          tabs: { column: "status" },
          tableOptions: {
            grouped: { groupBy: "reference" },
            views: {
              items: [
                {
                  id: "web",
                  label: "Web",
                  filters: [{ column: "channel", value: "web" }],
                  sort: [{ column: "total" }],
                },
              ],
            },
          },
        }),
      ),
      "first",
    );
    const fields = ["reference", "status", "channel", "total"].map(
      (column) => ({ column }),
    );
    expectOk(await MapResources(ordersInput({ fields })), "remap");
    expect(await pageSource()).to.include("tabsFrom");
    expect([
      await ordersFlag("status", "filterable"),
      await ordersFlag("channel", "filterable"),
      await ordersFlag("total", "sortable"),
      await ordersFlag("reference", "sortable"),
    ]).to.deep.equal([true, true, true, true]);
  });

  it("marks no column for the views a remap replaces", async () => {
    const views = (column: string) => ({
      items: [{ id: "one", label: "One", filters: [{ column, value: "x" }] }],
    });
    const fields = [{ column: "reference" }, { column: "channel" }];
    expectOk(
      await MapResources(
        ordersInput({ fields, tableOptions: { views: views("channel") } }),
      ),
      "first",
    );
    expectOk(
      await MapResources(
        ordersInput({ fields, tableOptions: { views: views("reference") } }),
      ),
      "remap",
    );
    expect(await ordersFlag("channel", "filterable")).to.not.equal(true);
    expect(await ordersFlag("reference", "filterable")).to.equal(true);
  });
});
