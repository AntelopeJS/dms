import { expect } from "chai";
import {
  AddBlock,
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
const TOTALS = 'export class Totals {\n  static readonly currency = "EUR";\n}';

let app: Fixture;

describe("a page class without a name, after another class of its file (fails on a save that finds the class again by name, or takes the first one)", function () {
  this.timeout(60_000);

  before(async () => {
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
        config: { title: "Card" },
      }),
      "AddBlock",
    );
    app.write(
      PAGE_FILE,
      app
        .read(PAGE_FILE)
        .replace("@RegisterPage()", () => `${TOTALS}\n\n@RegisterPage()`)
        .replace(/export class \w+ extends/, "export default class extends"),
    );
  });

  after(destroyFixture);

  it("keeps its blocks and takes the new one, and the other class stays as it was", async () => {
    const blocks = [
      { name: "card", preserve: true },
      { name: "sales", type: "KpiCard", config: { title: "Sales" } },
    ];
    expectOk(await SetPageBlocks(PAGE, { blocks }), "SetPageBlocks");

    expect(app.read(PAGE_FILE)).to.include(TOTALS);
    const structure = expectOk(
      await GetPageStructure(PAGE),
      "GetPageStructure",
    );
    expect(structure.blocks.map(({ name }) => name)).to.deep.equal([
      "card",
      "sales",
    ]);
  });
});
