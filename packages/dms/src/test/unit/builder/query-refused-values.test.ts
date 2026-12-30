import { expect } from "chai";
import type { AddQueryInput } from "@antelopejs/interface-dms-builder";
import { AddQuery } from "../../../implementations/dms-builder";
import { PAGE, queryShop, useQueryShop } from "./helpers/query-shop";
import { pointersOf as refusedAt } from "./helpers/refusal";

function add(
  template: string,
  params: NonNullable<AddQueryInput["params"]>,
): ReturnType<typeof AddQuery> {
  return AddQuery(PAGE, {
    name: "orders",
    resource: "order",
    template,
    params,
  });
}

describe("a parameter no database could read: written into the model, it answers ok here and an error to each person who opens the page", () => {
  useQueryShop();

  beforeEach(() => {
    queryShop();
  });

  it("refuses a date that names no day", async function () {
    this.timeout(60_000);
    const result = await add("count", {
      where: [{ field: "createdAt", op: "ge", value: "not a date" }],
    });

    expect(refusedAt(result)).to.deep.equal(["/where/0/value"]);
  });

  it("refuses a time zone that does not exist", async function () {
    this.timeout(60_000);
    const result = await add("series", {
      groupBy: "createdAt",
      bucket: "month",
      timezone: "Mars/Olympus",
    });

    expect(refusedAt(result)).to.deep.equal(["/timezone"]);
  });
});
