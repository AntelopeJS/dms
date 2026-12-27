import { expect } from "chai";
import {
  AddQuery,
  ConfigureQuery,
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
  RemoveQuery,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import type { AddQueryInput } from "@antelopejs/interface-dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "./harness";

const PAGE = "/shop/board";
const MODEL_FILE = "order/database.ts";
const PAGE_FILE = "board/page.ts";
const OP_TIMEOUT = 60_000;
const AUTHOR_METHOD = 'revenue() {\n    return this.table.sum("amount");\n  }';

/** The query whose chain is the author's own, so it calls the author's method. */
const REVENUE: AddQueryInput = {
  name: "revenue",
  resource: "order",
  template: "aggregate",
  params: { op: "sum", field: "amount" },
};

let app: Fixture;

async function methodOf(name: string): Promise<string | undefined> {
  const page = expectOk(await GetPageStructure(PAGE), "GetPageStructure");
  return page.queries.find((query) => query.name === name)?.modelMethod;
}

/** Gives the model a method of the author's, called from a job of theirs. */
function writeAuthorCode(): void {
  const model = app.read(MODEL_FILE);
  const opening = /(class OrderModel extends [^{]*\{)\s*\}/;
  expect(model).to.match(opening);
  app.write(MODEL_FILE, model.replace(opening, `$1\n  ${AUTHOR_METHOD}\n}`));
  app.write(
    "nightly.ts",
    'import type { OrderModel } from "./order/database";\n\nexport async function nightlyReport(model: OrderModel): Promise<number> {\n  return await model.revenue().run();\n}\n',
  );
  app.write("index.ts", `${app.read("index.ts")}export * from "./nightly";\n`);
}

describe("a model method the author's own code calls: a query that rewrites or drops it changes what that code answers", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreateResource({
        name: "order",
        fields: [
          { name: "amount", dataType: { $dataType: "number" } },
          { name: "status", dataType: { $dataType: "string" } },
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
    writeAuthorCode();
    snapshotFixture();
  });

  beforeEach(() => {
    app = createFixture({ fromSnapshot: true });
  });

  after(() => destroyFixture());

  it("writes a new query of its name under a suffixed method", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddQuery(PAGE, { ...REVENUE, template: "count", params: {} }),
      "AddQuery",
    );

    expect(app.read(MODEL_FILE)).to.contain(AUTHOR_METHOD);
    expect(app.read(MODEL_FILE)).to.contain(
      "revenue2() {\n    return this.table.count();",
    );
    expect(app.read(PAGE_FILE)).to.contain("model.revenue2().run()");
  });

  it("moves a query that shared it to a method of its own when its chain changes", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(await AddQuery(PAGE, REVENUE), "AddQuery");
    expect(await methodOf("revenue"), "the chains are the same").to.equal(
      "revenue",
    );

    expectOk(
      await ConfigureQuery(`${PAGE}@revenue`, {
        params: { op: "avg", field: "amount" },
      }),
      "ConfigureQuery",
    );
    expect(app.read(MODEL_FILE)).to.contain(AUTHOR_METHOD);
    expect(await methodOf("revenue")).to.equal("revenue2");

    expectOk(
      await ConfigureQuery(`${PAGE}@revenue`, {
        params: { op: "max", field: "amount" },
      }),
      "ConfigureQuery",
    );
    expect(
      await methodOf("revenue"),
      "its own method is rewritten in place",
    ).to.equal("revenue2");
    expect(app.read(MODEL_FILE)).to.not.contain(".avg(");
  });

  it("is kept when a page save changes the query that shared it", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await SetPageBlocks(PAGE, { blocks: [], queries: [REVENUE] }),
      "SetPageBlocks",
    );
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [],
        queries: [{ ...REVENUE, params: { op: "avg", field: "amount" } }],
      }),
      "SetPageBlocks",
    );

    expect(app.read(MODEL_FILE)).to.contain(AUTHOR_METHOD);
    expect(await methodOf("revenue")).to.equal("revenue2");
  });

  it("stays when the query that shared it is removed", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(await AddQuery(PAGE, REVENUE), "AddQuery");
    expectOk(await RemoveQuery(`${PAGE}@revenue`), "RemoveQuery");

    expect(app.read(PAGE_FILE)).to.not.contain("model.revenue()");
    expect(app.read(MODEL_FILE)).to.contain(AUTHOR_METHOD);
  });
});

describe("a query that moves to another resource", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    for (const name of ["refund", "order"]) {
      expectOk(
        await CreateResource({
          name,
          fields: [{ name: "amount", dataType: { $dataType: "number" } }],
        }),
        "CreateResource",
      );
    }
    expectOk(
      await CreatePage({
        name: "board",
        displayName: "Board",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    writeAuthorCode();
  });

  after(() => destroyFixture());

  it("leaves the method of its name the author wrote there", async function () {
    this.timeout(OP_TIMEOUT);
    const refunded = { ...REVENUE, template: "count", params: {} };
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [],
        queries: [{ ...refunded, resource: "refund" }],
      }),
      "SetPageBlocks",
    );
    expectOk(
      await SetPageBlocks(PAGE, { blocks: [], queries: [refunded] }),
      "SetPageBlocks",
    );

    expect(app.read(MODEL_FILE)).to.contain(AUTHOR_METHOD);
    expect(app.read(PAGE_FILE)).to.contain("model.revenue2().run()");
  });
});
