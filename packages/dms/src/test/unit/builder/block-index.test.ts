import { expect } from "chai";
import {
  AddBlock,
  ComposePage,
  CreateCategory,
  CreatePage,
  GetPageStructure,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const OP_TIMEOUT = 60_000;
const NEW_CARD = { name: "added", type: "KpiCard", config: { title: "Added" } };

/** Two blocks after a helper the page structure does not list. */
const STATICS = `) {
  // what the cards count
  static _period = "month";

  // about the first
  static first = KpiCard({ title: "First" });

  // about the last
  static last = KpiCard({ title: "Last" });
}
`;

let app: Fixture;
let page = "";

async function blockNames(): Promise<string[]> {
  const { blocks } = expectOk(await GetPageStructure(PAGE), "read");
  return blocks.map(({ name }) => name);
}

describe("the index of a block added to a page counts the blocks the page structure lists: counting a helper static puts the block one place early, and an index below zero reaches the class editor, which throws", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreatePage({
        name: "board",
        displayName: "Board",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    page = `import { KpiCard } from "@antelopejs/interface-dms/base";\n${app
      .read(PAGE_FILE)
      .replace(/\) \{\}\s*$/, STATICS)}`;
    expect(page, "the page holds the statics").to.contain("static last");
  });

  beforeEach(() => app.write(PAGE_FILE, page));

  after(() => destroyFixture());

  it("places the block between the two listed, each keeping its comment", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(await AddBlock({ page: PAGE, index: 1, ...NEW_CARD }), "add");

    expect(await blockNames()).to.deep.equal(["first", "added", "last"]);
    expect(app.read(PAGE_FILE)).to.match(
      /\/\/ about the first\n\s*static first/,
    );
    expect(app.read(PAGE_FILE)).to.match(/\/\/ about the last\n\s*static last/);
  });

  it("moves an index below zero to the start, with a warning", async function () {
    this.timeout(OP_TIMEOUT);
    const result = await AddBlock({ page: PAGE, index: -1, ...NEW_CARD });

    expectOk(result, "add");
    expect(result.ok && result.warnings?.map(({ code }) => code)).to.deep.equal(
      ["index_clamped"],
    );
    expect(await blockNames()).to.deep.equal(["added", "first", "last"]);
  });

  it("keeps a helper's comment on the helper when a draft rewrites the blocks", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [
          { name: "last", type: "KpiCard", config: { title: "Last" } },
          { name: "first", type: "KpiCard", config: { title: "First" } },
        ],
      }),
      "SetPageBlocks",
    );

    expect(await blockNames()).to.deep.equal(["last", "first"]);
    expect(app.read(PAGE_FILE)).to.match(
      /\/\/ what the cards count\n\s*static _period/,
    );
  });

  it("composes a block after the one named", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await ComposePage({
        page: PAGE,
        placement: { after: "first" },
        blocks: [NEW_CARD],
      }),
      "compose",
    );

    expect(await blockNames()).to.deep.equal(["first", "added", "last"]);
  });
});
