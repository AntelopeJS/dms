import { expect } from "chai";
import {
  AddBlock,
  ConfigureBlock,
  ConfigurePage,
  CreateCategory,
  CreatePage,
  GetPageStructure,
  ListPages,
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
const CARD = `${PAGE}#card`;
const OP_TIMEOUT = 60_000;

let app: Fixture;
let emitted = "";

function writeWith(option: string, written: string): void {
  expect(emitted, "the page holds the option").to.contain(option);
  app.write(PAGE_FILE, emitted.replace(option, written));
}

describe('an option whose name its author quoted (`{ "title": "Card" }`) is the same option as an unquoted one: missed, a patch writes it twice, a removal answers `ok` and removes nothing, and a page loses its category', () => {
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
    expectOk(
      await AddBlock({
        page: PAGE,
        name: "card",
        type: "KpiCard",
        config: { title: "Card", staticValue: 1.5 },
      }),
      "AddBlock",
    );
    emitted = app.read(PAGE_FILE);
  });

  after(() => destroyFixture());

  it("replaces a page's quoted title in place", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith('displayName: "Board"', '"displayName": "Board"');

    expectOk(await ConfigurePage(PAGE, { displayName: "New" }), "rename");

    expect(app.read(PAGE_FILE).match(/displayName.*/g)).to.deep.equal([
      'displayName": "New",',
    ]);
  });

  it("lists the page under the category it names", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith("category: shopCategory", '"category": shopCategory');

    expect((await ListPages()).map(({ ref }) => ref)).to.deep.equal([PAGE]);
  });

  it("removes a block's quoted option", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith("staticValue: 1.5", '"staticValue": 1.5');

    expectOk(await ConfigureBlock(CARD, { staticValue: undefined }), "clear");

    expect(app.read(PAGE_FILE)).to.not.contain("staticValue");
  });

  it("configures a block a draft wrote around an option it keeps as code", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith("staticValue: 1.5", "staticValue: Math.round(1.5)");
    const { blocks } = expectOk(await GetPageStructure(PAGE), "read");
    const [card] = blocks;
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [
          {
            name: card.name,
            type: card.type ?? undefined,
            lockedOptions: card.lockedOptions,
            config: { title: "Drafted" },
          },
        ],
      }),
      "SetPageBlocks",
    );

    expectOk(await ConfigureBlock(CARD, { title: "Configured" }), "configure");

    expect(app.read(PAGE_FILE)).to.contain(
      'KpiCard({ title: "Configured", staticValue: Math.round(1.5) })',
    );
  });
});
