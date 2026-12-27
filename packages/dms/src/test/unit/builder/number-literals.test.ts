import { expect } from "chai";
import {
  AddBlock,
  CreateCategory,
  CreatePage,
  GetPageStructure,
  ListPages,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import { defined } from "../../helpers/defined";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;
let emitted = "";

function writeWith(option: string, written: string): void {
  expect(emitted, "the page holds the option").to.contain(option);
  app.write(PAGE_FILE, emitted.replace(option, written));
}

async function card() {
  const { blocks } = expectOk(await GetPageStructure(PAGE), "GetPageStructure");
  return defined(blocks[0]);
}

describe("a number the compiler spells with an exponent (`0.0000001`, `1e21`) reads as the number it is: cut at the exponent, it reads as 1, and saving another option writes that 1 into the page", () => {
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
        config: { title: "Card", staticValue: 42 },
      }),
      "AddBlock",
    );
    emitted = app.read(PAGE_FILE);
  });

  after(() => destroyFixture());

  it("reads each spelling of a number as its value", async function () {
    this.timeout(OP_TIMEOUT);
    const spellings: [string, number][] = [
      ["0.0000001", 1e-7],
      ["1e21", 1e21],
      ["-1e-7", -1e-7],
      ["5e-324", 5e-324],
      ["2.5e-7", 2.5e-7],
      ["1_000", 1000],
      ["0xff", 255],
    ];
    for (const [spelling, value] of spellings) {
      writeWith("staticValue: 42", `staticValue: ${spelling}`);
      expect((await card()).config?.staticValue, spelling).to.equal(value);
    }
  });

  it("keeps the number when a save changes another option", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith("staticValue: 42", "staticValue: 0.0000001");
    const { config } = await card();

    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [
          {
            name: "card",
            type: "KpiCard",
            config: { ...config, title: "Renamed" },
          },
        ],
      }),
      "SetPageBlocks",
    );

    expect(app.read(PAGE_FILE)).to.contain(
      'KpiCard({ title: "Renamed", staticValue: 1e-7 })',
    );
  });

  it("reads the position of a page in the menu", async function () {
    this.timeout(OP_TIMEOUT);
    writeWith('displayName: "Board"', 'displayName: "Board", order: 1e-7');

    expect((await ListPages()).map((page) => page.order)).to.deep.equal([1e-7]);
  });

  it("locks a number too large to hold instead of reading it as no number", async function () {
    this.timeout(OP_TIMEOUT);
    for (const spelling of ["1e400", "-1e400"]) {
      writeWith("staticValue: 42", `staticValue: ${spelling}`);
      const block = await card();
      expect(block.lockedOptions, spelling).to.have.property("staticValue");
      expect(block.config, spelling).to.deep.equal({ title: "Card" });
    }
  });
});
