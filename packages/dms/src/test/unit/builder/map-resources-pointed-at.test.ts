import { expect } from "chai";
import {
  GetMapping,
  ListPages,
  MapResources,
  PreviewMapResources,
} from "../../../implementations/dms-builder";
import { createFixture, expectOk } from "./harness";
import {
  answerText,
  connectCatalog,
  listing,
  mappingOf,
  removeCatalog,
} from "./helpers/mapped-catalog";
import { SHOP } from "./helpers/shop-orders";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

const ORDERS = listing("shop.orders", ["reference", "customer_id"], {
  label: "reference",
});

describe("mapping again a table that a column of another table points at: a remap that looks at its own table alone leaves that column a target the module fails to load with, or refuses the choices it read back", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createFixture({ modules: [MODULE] });
    connectCatalog(SHOP);
  });

  after(removeCatalog);

  it("refuses to take the TableView off it, in the preview too, and keeps its page", async () => {
    const customers = listing("shop.customers", ["name"], { label: "name" });
    expectOk(await MapResources(mappingOf([customers, ORDERS])), "first");
    const without = mappingOf([{ ...customers, tableView: false }]);
    for (const answer of [
      await PreviewMapResources(without),
      await MapResources(without),
    ]) {
      expect(answer.ok, "the answer is ok").to.equal(false);
      expect(answerText(answer)).to.match(
        /shop\.orders refers to shop\.customers/,
      );
    }
    expect((await ListPages()).map((page) => page.id)).to.include(
      "shop-customers",
    );
  });

  it("maps it again without a label when the column shows its key", async () => {
    const customers = listing("shop.customers", ["name"]);
    expectOk(await MapResources(mappingOf([customers, ORDERS])), "first");
    const read = expectOk(await GetMapping("shop", MODULE), "GetMapping");
    expect(
      read.find((entry) => entry.resource.relation === "shop.customers")
        ?.resource.label.value,
    ).to.equal(null);
    expectOk(await MapResources(mappingOf([customers])), "remap");
  });

  it("refuses to take the label a column shows, in the preview too", async () => {
    const customers = listing("shop.customers", ["name"], { label: "name" });
    expectOk(await MapResources(mappingOf([customers, ORDERS])), "first");
    const preview = await PreviewMapResources(
      mappingOf([listing("shop.customers", ["name"])]),
    );
    expect(preview.ok, "the preview is ok").to.equal(false);
    expect(answerText(preview)).to.include("no label to show");
  });
});
