import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import {
  freshApp,
  freshMappedApp,
  installShopCatalog,
  ordersInput,
  ordersPage,
  pageSource,
  refusal,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { OP_TIMEOUT } from "./mapped-database";

async function configureGrouped(grouped: JsonValue) {
  const { ref } = await ordersPage();
  return run(mockupTool("builder_configure_table_view"), {
    pageRef: ref,
    grouped,
  });
}

async function expectWritten(grouped: JsonValue): Promise<void> {
  const { text, isError } = await configureGrouped(grouped);
  expect(isError, text).to.equal(false);
}

async function expectRefused(
  grouped: JsonValue,
  pointer: string,
): Promise<void> {
  const before = await pageSource();
  const { text, isError } = await configureGrouped(grouped);
  expect(isError, text).to.equal(true);
  expect(text).to.include(pointer);
  expect(await pageSource(), "the page is left as it was").to.equal(before);
}

describe("[unit] the grouped order of builder_configure_table_view", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
    installShopCatalog();
  });

  beforeEach(freshMappedApp);

  after(removeShopCatalog);

  it('writes order "items" on a single select column into the page', async () => {
    await expectWritten({ groupBy: "status", order: "items" });
    expect(await pageSource()).to.include(
      'grouped: { groupByField: "status", order: "items" }',
    );
  });

  it("writes a list of values into the page, in the order sent", async () => {
    await expectWritten({ groupBy: "status", order: ["pending", "paid"] });
    expect(await pageSource()).to.include(
      'grouped: { groupByField: "status", order: ["pending", "paid"] }',
    );
  });

  it("removes the order the page holds when it is sent as null, and keeps the other grouped options", async () => {
    await expectWritten({
      groupBy: "status",
      order: ["paid"],
      collapsible: true,
    });
    expect(await pageSource()).to.include('order: ["paid"]');
    await expectWritten({ groupBy: "status", order: null });
    const source = await pageSource();
    expect(source).to.not.include('order: ["paid"]');
    expect(source).to.include(
      'grouped: { groupByField: "status", collapsible: true }',
    );
  });

  it("keeps the order the page holds when the settings leave it out", async () => {
    await expectWritten({ groupBy: "status", order: ["paid"] });
    await expectWritten({ groupBy: "status", count: true });
    expect(await pageSource()).to.include('order: ["paid"]');
  });

  it("writes the order it is sent when the grouped column changes, instead of dropping it", async () => {
    await expectWritten({ groupBy: "status", order: ["paid"] });
    await expectWritten({ groupBy: "channel", order: ["web", "shop"] });
    expect(await pageSource()).to.include(
      'grouped: { groupByField: "channel", order: ["web", "shop"] }',
    );
  });

  it('refuses order "items" on a column that is not a select', async () => {
    await expectRefused(
      { groupBy: "channel", order: "items" },
      "/grouped/order",
    );
  });

  it("refuses an order with rows grouped by day", async () => {
    await expectRefused(
      { groupBy: "created_at", by: "day", order: ["2024-01-01"] },
      "/grouped/order",
    );
  });

  it("refuses an order that names a value twice", async () => {
    await expectRefused(
      { groupBy: "status", order: ["paid", "paid"] },
      "/grouped/order",
    );
  });

  it("refuses an empty list and a list of more than 50 values", async () => {
    await expectRefused({ groupBy: "status", order: [] }, "order");
    await expectRefused(
      {
        groupBy: "status",
        order: Array.from({ length: 51 }, (_, index) => `value-${index}`),
      },
      "order",
    );
  });

  it("refuses an empty list and a list of more than 50 values sent to ConfigureTableView, which the tool's schema does not guard", async () => {
    const { ref } = await ordersPage();
    for (const order of [
      [],
      Array.from({ length: 51 }, (_, index) => `value-${index}`),
    ]) {
      expect(
        refusal(
          await Builder.ConfigureTableView(ref, {
            grouped: { groupBy: "status", order },
          }),
        ),
      ).to.include("/grouped/order");
    }
  });
});

describe("[unit] the grouped order of builder_map_resources", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
    installShopCatalog();
  });

  beforeEach(freshApp);

  after(removeShopCatalog);

  it("writes tableOptions.grouped.order into the mapped page", async () => {
    const { text, isError } = await run(
      mockupTool("builder_map_resources"),
      z.json().parse(
        ordersInput({
          tableOptions: { grouped: { groupBy: "status", order: "items" } },
        }),
      ),
    );
    expect(isError, text).to.equal(false);
    expect(text).to.not.include("page_not_written");
    expect(await pageSource()).to.include(
      'grouped: { groupByField: "status", order: "items" }',
    );
  });
});
