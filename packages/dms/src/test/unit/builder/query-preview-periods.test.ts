import { Schema } from "@antelopejs/interface-database";
import type { AddQueryInput } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  AddQuery,
  CreateCategory,
  CreatePage,
  CreateResource,
  PreviewQuery,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;
const SCHEMA = "preview-periods-test";

const MONTHLY: AddQueryInput = {
  name: "monthly",
  resource: "sale",
  template: "series",
  params: { op: "sum", field: "amount", groupBy: "soldAt", bucket: "month" },
  response: "items",
};

let app: Fixture;

describe("previewing a series by period: one that names no period shows 202601 where the page shows Jan 2026", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreateResource({
        name: "sale",
        schema: SCHEMA,
        fields: [
          { name: "amount", dataType: { $dataType: "number" } },
          { name: "soldAt", dataType: { $dataType: "date" } },
        ],
      }),
      "CreateResource",
    );
    expectOk(
      await CreatePage({
        name: "board",
        displayName: "Board",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    const schema = new Schema(SCHEMA, {
      sales: {
        fields: { _id: "string", amount: "number", soldAt: "date" },
        indexes: {},
      },
    });
    await schema
      .instance()
      .table("sales")
      .insert([
        { _id: "s1", amount: 100, soldAt: new Date("2026-01-10T12:00:00Z") },
        { _id: "s2", amount: 50, soldAt: new Date("2026-01-20T12:00:00Z") },
        { _id: "s3", amount: 30, soldAt: new Date("2026-02-05T12:00:00Z") },
      ])
      .run();
  });

  after(() => destroyFixture());

  it("names each period as the written route does", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(await AddQuery("/shop/board", MONTHLY), "AddQuery");
    expect(
      app.read("board/page.ts"),
      "the route hands its helper the period",
    ).to.contain('bucket: "month"');

    const preview = expectOk(
      await PreviewQuery({ query: MONTHLY }),
      "PreviewQuery",
    );
    expect(preview.body).to.deep.equal({
      items: [
        { id: 202601, title: "Jan 2026", value: 150 },
        { id: 202602, title: "Feb 2026", value: 30 },
      ],
    });
  });
});
