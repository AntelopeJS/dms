import { expect } from "chai";
import type { MappedField } from "@antelopejs/interface-dms-builder";
import { MapResources } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  closeShop,
  customers,
  inputOf,
  openShop,
  orders,
} from "./helpers/label-defaults-shop";
import { mappedRelation } from "./helpers/mapped-catalog";
import { OP_TIMEOUT } from "./mapped-database";

const PLAIN: MappedField[] = [
  { column: "reference" },
  { column: "customer_id" },
  { column: "status" },
];

async function customerRelation(): Promise<string | undefined> {
  const entry = await mappedRelation("shop.orders");
  return entry.resource.fields.find((field) => field.column === "customer_id")
    ?.relation?.value;
}

describe("mapping a declared foreign key left without a relation", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(openShop);

  afterEach(closeShop);

  it("makes the column a relation column onto a target of the batch", async () => {
    expectOk(
      await MapResources(inputOf(customers(), orders(PLAIN))),
      "MapResources",
    );
    expect(await customerRelation()).to.equal("shop.customers");
  });

  it("makes the column a relation column onto a target mapped by an earlier call", async () => {
    expectOk(await MapResources(inputOf(customers())), "target alone");
    expectOk(await MapResources(inputOf(orders(PLAIN))), "orders alone");
    expect(await customerRelation()).to.equal("shop.customers");
  });

  it("writes the column plain when the call sends a null relation", async () => {
    expectOk(
      await MapResources(
        inputOf(
          customers(),
          orders([{ column: "customer_id", relation: null }]),
        ),
      ),
      "MapResources",
    );
    expect(await customerRelation()).to.equal(undefined);
  });

  it("writes the column plain, and keeps the relation, when the target is not mapped", async () => {
    const result = await MapResources(inputOf(orders(PLAIN)));
    expectOk(result, "MapResources");
    expect(await customerRelation()).to.equal(undefined);
    const warnings = result.ok ? (result.warnings ?? []) : [];
    expect(warnings.map((warning) => warning.code)).to.not.include(
      "relation_skipped",
    );
  });
});
