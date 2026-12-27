import { expect } from "chai";
import type {
  AddQueryInput,
  BlockDraft,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const COUNT: AddQueryInput = {
  name: "orders",
  resource: "order",
  template: "count",
};

let app: Fixture;

function card(address: string): BlockDraft {
  return {
    name: "card",
    type: "KpiCard",
    config: { title: "Orders", fetchUrl: `/dms/pages${PAGE}${address}` },
  };
}

/** Saves a page whose card reads `query` at `address`. */
async function savePage(query: AddQueryInput, address: string): Promise<void> {
  expectOk(
    await SetPageBlocks(PAGE, { blocks: [card(address)], queries: [query] }),
    "SetPageBlocks",
  );
}

async function queryNames(): Promise<string[]> {
  const { queries } = expectOk(
    await GetPageStructure(PAGE),
    "GetPageStructure",
  );
  return queries.map((query) => query.name);
}

async function expectKept(result: OpResult<unknown>): Promise<void> {
  expect(result).to.have.property("ok", true);
  expect(await queryNames()).to.deep.equal(["orders"]);
  expect(result).to.have.nested.property("warnings[0].code", "query_kept");
}

function keepsWhatABlockReads(): void {
  it("keeps the query of a block the draft preserves", async function () {
    this.timeout(60_000);
    await savePage(COUNT, "/stats/orders");

    await expectKept(
      await SetPageBlocks(PAGE, {
        blocks: [{ name: "card", preserve: true }],
        queries: [],
      }),
    );
  });

  it("keeps the query of a block whose address is locked in code", async function () {
    this.timeout(60_000);
    await savePage(COUNT, "/stats/orders");
    app.write(
      PAGE_FILE,
      app
        .read(PAGE_FILE)
        .replace(
          `"/dms/pages${PAGE}/stats/orders"`,
          `["/dms/pages${PAGE}/stats/orders"].join("")`,
        ),
    );
    const { blocks } = expectOk(
      await GetPageStructure(PAGE),
      "GetPageStructure",
    );
    expect(blocks[0].lockedOptions).to.have.property("fetchUrl");

    await expectKept(
      await SetPageBlocks(PAGE, {
        blocks: [
          { name: "card", type: "KpiCard", config: { title: "Orders" } },
        ],
        queries: [],
      }),
    );
  });

  it("keeps the query of a block whose address carries parameters", async function () {
    this.timeout(60_000);
    const address = "/stats/orders?status=paid";
    await savePage(COUNT, address);

    await expectKept(
      await SetPageBlocks(PAGE, { blocks: [card(address)], queries: [] }),
    );
  });

  it("keeps the query of a block whose address fills a path segment", async function () {
    this.timeout(60_000);
    const byStatus: AddQueryInput = {
      ...COUNT,
      endpoint: "/stats/by/:status",
      params: {
        where: [
          {
            field: "status",
            op: "eq",
            value: { $param: { name: "status", in: "param" } },
          },
        ],
      },
    };
    await savePage(byStatus, "/stats/by/paid");

    await expectKept(
      await SetPageBlocks(PAGE, {
        blocks: [card("/stats/by/paid")],
        queries: [],
      }),
    );
  });

  it("removes a query whose address another query of the draft takes over", async function () {
    this.timeout(60_000);
    await savePage(COUNT, "/stats/orders");

    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [card("/stats/orders")],
        queries: [{ ...COUNT, name: "sales", endpoint: "/stats/orders" }],
      }),
      "SetPageBlocks",
    );

    expect(await queryNames()).to.deep.equal(["sales"]);
  });
}

describe("a query the draft leaves out while a block of the page still reads it: looked for in the draft's own options alone, it is deleted without a word and the block asks a route that is gone", () => {
  before(async function () {
    this.timeout(120_000);
    createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreateResource({
        name: "order",
        fields: [
          {
            name: "status",
            label: "Status",
            dataType: { $dataType: "string" },
          },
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
    snapshotFixture();
  });

  beforeEach(() => {
    app = createFixture({ fromSnapshot: true });
  });

  after(() => destroyFixture());

  keepsWhatABlockReads();
});
