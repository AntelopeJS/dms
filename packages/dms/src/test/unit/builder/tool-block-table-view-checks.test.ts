import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import * as implementation from "../../../implementations/dms-builder";
import { defined } from "../../helpers/defined";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import {
  freshMappedApp,
  installShopCatalog,
  ordersPage,
  pageSource,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { OP_TIMEOUT } from "./mapped-database";

const ITEMS_ON_TEXT = { groupByField: "channel", order: "items" };
const ITEMS_REFUSAL = "follows the items of a select column";

async function configureTable(patch: Record<string, JsonValue>) {
  const { ref } = await ordersPage();
  return run(mockupTool("builder_configure_block"), {
    path: `${ref}#table`,
    patch,
  });
}

async function ordersRef(): Promise<string> {
  const orders = (await Builder.ListResources()).find(
    (resource) => resource.tableName === "orders",
  );
  return defined(orders).ref;
}

async function addTable(config: Record<string, JsonValue>) {
  const { ref } = await ordersPage();
  return run(mockupTool("builder_add_block"), {
    page: ref,
    name: "ordersAgain",
    type: "TableView",
    controller: await ordersRef(),
    config,
  });
}

/** Marks the status column sortable, which a grouped display needs to register. */
async function sortableStatus(): Promise<void> {
  const marked = await Builder.ConfigureField(`${await ordersRef()}#status`, {
    sortable: true,
  });
  expect(marked.ok, JSON.stringify(marked)).to.equal(true);
}

async function expectRefused(
  write: () => ReturnType<typeof run>,
  pointer: string,
  message: string,
): Promise<void> {
  const before = await pageSource();
  const { text, isError } = await write();
  expect(isError, text).to.equal(true);
  expect(text).to.include(pointer);
  expect(text).to.include(message);
  expect(await pageSource(), "the page is left as it was").to.equal(before);
}

describe("[unit] the TableView checks of builder_configure_block and builder_add_block", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
    installShopCatalog();
  });

  beforeEach(freshMappedApp);

  after(removeShopCatalog);

  it('builder_configure_block refuses grouped order "items" on a text column, as builder_configure_table_view does (fails when the tool writes a page registration throws on)', async () => {
    await expectRefused(
      () => configureTable({ grouped: ITEMS_ON_TEXT }),
      "/patch/grouped/order",
      ITEMS_REFUSAL,
    );
  });

  it("builder_configure_block refuses a kanban on a text column (fails when the tool skips the kanban check)", async () => {
    await expectRefused(
      () => configureTable({ kanban: { groupByField: "channel" } }),
      "/patch/kanban/groupByField",
      "a kanban groups on a single-choice column",
    );
  });

  it("builder_configure_block refuses a grouped order that names a value twice, sent with replace (fails when replace skips the check)", async () => {
    const { ref } = await ordersPage();
    await expectRefused(
      () =>
        run(mockupTool("builder_configure_block"), {
          path: `${ref}#table`,
          patch: { grouped: { groupByField: "status", order: ["a", "a"] } },
          replace: true,
        }),
      "/patch/grouped/order",
      "an order lists a value twice",
    );
  });

  it("builder_configure_block refuses grouped on a column that is not sortable (fails when the tool writes a grouped display registration throws on)", async () => {
    await expectRefused(
      () => configureTable({ grouped: { groupByField: "status" } }),
      "/patch/grouped/groupByField",
      "is not sortable",
    );
  });

  it('builder_configure_block writes grouped order "items" on a sortable select column (fails when the check refuses a valid order)', async () => {
    await sortableStatus();
    const { text, isError } = await configureTable({
      grouped: { groupByField: "status", order: "items" },
    });
    expect(isError, text).to.equal(false);
    expect(await pageSource()).to.include(
      'grouped: { groupByField: "status", order: "items" }',
    );
  });

  it('builder_add_block refuses a TableView grouped order "items" on a text column (fails when the tool writes a page registration throws on)', async () => {
    await expectRefused(
      () => addTable({ grouped: ITEMS_ON_TEXT }),
      "/config/grouped/order",
      ITEMS_REFUSAL,
    );
  });

  it("builder_add_block refuses a TableView kanban on a text column (fails when the tool skips the kanban check)", async () => {
    await expectRefused(
      () => addTable({ kanban: { groupByField: "channel" } }),
      "/config/kanban/groupByField",
      "a kanban groups on a single-choice column",
    );
  });

  it("builder_add_block writes a TableView with a kanban and a grouped order on the sortable status column (fails when the check refuses valid options)", async () => {
    await sortableStatus();
    const { text, isError } = await addTable({
      kanban: { groupByField: "status" },
      grouped: { groupByField: "status", order: ["paid", "pending"] },
    });
    expect(isError, text).to.equal(false);
    const source = await pageSource();
    expect(source).to.include("ordersAgain");
    expect(source).to.include(
      'grouped: { groupByField: "status", order: ["paid", "pending"] }',
    );
  });
});
