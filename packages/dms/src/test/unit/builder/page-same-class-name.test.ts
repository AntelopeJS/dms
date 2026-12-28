import { expect } from "chai";
import {
  AddBlock,
  AddQuery,
  ConfigureBlock,
  ConfigureQuery,
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
  RemoveQuery,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "./harness";
import { queryNamed } from "./helpers/query-shop";

const MODULE = "shop";
const PAGE = "/shop/board";
const MODEL_SOURCE = `../modules/${MODULE}/src/customer/database.ts`;
const OP_TIMEOUT = 60_000;

let app: Fixture;

function textField(name: string) {
  return { name, dataType: { $dataType: "string" } };
}

/** The project's own customer, served under another route and kept in another table, whose classes are named like the module's. */
async function createProjectCustomer(): Promise<void> {
  expectOk(
    await CreateResource({ name: "customer", fields: [textField("region")] }),
    "CreateResource of the project",
  );
  app.write(
    "customer/data-api.ts",
    app
      .read("customer/data-api.ts")
      .replace("/api/customer", "/api/crm/customer"),
  );
  const database = app.read("customer/database.ts");
  expect(database).to.include('"customers"');
  app.write(
    "customer/database.ts",
    database.replaceAll('"customers"', '"crm_customers"'),
  );
}

/** The module's customer, and a page that shows it in a table, a relation field and a query. */
async function createShop(): Promise<void> {
  const state = {
    name: "state",
    dataType: {
      $dataType: "select",
      config: { items: [{ label: "Open", value: "open" }] },
    },
  };
  expectOk(
    await CreateResource({
      name: "customer",
      module: MODULE,
      fields: [textField("title"), state],
    }),
    "CreateResource of the module",
  );
  const { ref } = expectOk(
    await CreateCategory({ name: "shop", displayName: "Shop", module: MODULE }),
    "CreateCategory",
  );
  expectOk(
    await CreatePage({
      name: "board",
      displayName: "Board",
      category: ref,
      module: MODULE,
    }),
    "CreatePage",
  );
  expectOk(
    await AddBlock({
      page: PAGE,
      name: "table",
      type: "TableView",
      controller: "customer",
      config: {},
    }),
    "AddBlock table",
  );
  expectOk(
    await AddBlock({
      page: PAGE,
      name: "form",
      type: "Form",
      config: {
        fields: [
          {
            id: "customer",
            label: "Customer",
            type: {
              $dataType: "relation",
              config: {
                dataApiController: { $ref: { resource: "customer" } },
                keyMapping: { label: "title" },
              },
            },
          },
        ],
      },
    }),
    "AddBlock form",
  );
  expectOk(
    await AddQuery(PAGE, {
      name: "byState",
      resource: "customer",
      template: "series",
      params: { op: "count", groupBy: "state" },
    }),
    "AddQuery",
  );
}

async function pageBlock(name: string) {
  const { blocks } = expectOk(await GetPageStructure(PAGE), "GetPageStructure");
  return blocks.find((block) => block.name === name);
}

describe("a page over a resource whose class names another resource has too (fails on a reader that takes the first resource of that name, not the one the page imports)", function () {
  this.timeout(OP_TIMEOUT);

  before(async function () {
    this.timeout(120_000);
    app = createFixture({ modules: [MODULE] });
    await createProjectCustomer();
    await createShop();
    snapshotFixture();
  });

  beforeEach(() => {
    app = createFixture({ modules: [MODULE], fromSnapshot: true });
  });

  after(destroyFixture);

  it("reads the table's resource as the one the page imports", async () => {
    expect((await pageBlock("table"))?.controller).to.equal("customer");
  });

  it("reads a relation field's resource as the one the page imports, and saves the page as read", async () => {
    expect((await pageBlock("form"))?.config).to.have.deep.nested.property(
      "fields[0].type.config.dataApiController",
      { $ref: { resource: "customer" } },
    );
    const { blocks, version } = expectOk(
      await GetPageStructure(PAGE),
      "GetPageStructure",
    );
    expectOk(
      await SetPageBlocks(
        PAGE,
        {
          blocks: blocks.map(({ name, type, controller, config }) => ({
            name,
            type: type ?? undefined,
            controller,
            config,
          })),
        },
        { expectedVersion: version },
      ),
      "SetPageBlocks",
    );
    expect(
      expectOk(await GetPageStructure(PAGE), "GetPageStructure").blocks,
    ).to.deep.equal(blocks);
  });

  it("checks a table's columns against that resource", async () => {
    const groupedBy = (groupByField: string) =>
      ConfigureBlock(
        `${PAGE}#table`,
        { kanban: { groupByField } },
        { agent: true },
      );
    const refused = await groupedBy("region");
    expect(JSON.stringify(refused)).to.include(
      'the table has no column \\"region\\"',
    );
    expectOk(await groupedBy("state"), "ConfigureBlock on its own column");
  });

  it("reads a query of that resource, and changes it", async () => {
    expect(await queryNamed("byState")).to.include({
      resource: "customer",
      template: "series",
    });
    expectOk(
      await ConfigureQuery(`${PAGE}@byState`, {
        params: { op: "count", groupBy: "title" },
      }),
      "ConfigureQuery",
    );
    expect(app.read(MODEL_SOURCE)).to.include("title");
  });

  it("removes the query's method from that resource's model", async () => {
    expect(app.read(MODEL_SOURCE)).to.include("byState(");
    expectOk(await RemoveQuery(`${PAGE}@byState`), "RemoveQuery");
    expect(app.read(MODEL_SOURCE)).to.not.include("byState(");
  });
});
