import { expect } from "chai";
import type {
  AddQueryInput,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { AddQuery } from "../../../implementations/dms-builder";
import { destroyFixture } from "./harness";
import { PAGE, queryShop, snapshotQueryShop } from "./helpers/query-shop";

/** Where an `invalid_config` refusal points; empty for any other answer. */
function refusedAt(result: OpResult<unknown>): string[] {
  return !result.ok && result.error.code === "invalid_config"
    ? result.error.issues.map(({ pointer }) => pointer)
    : [];
}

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
  before(async function () {
    this.timeout(120_000);
    await snapshotQueryShop();
  });

  beforeEach(() => {
    queryShop();
  });

  after(() => destroyFixture());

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
