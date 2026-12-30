import { expect } from "chai";
import { AddBlock, RemoveBlock } from "../../../implementations/dms-builder";
import { destroyFixture, expectOk, type Fixture } from "./harness";
import { createBoardFixture, PAGE, PAGE_FILE } from "./helpers/board-page";

const OP_TIMEOUT = 60_000;

let app: Fixture;
let empty = "";

describe("a block removed from a page takes the import and the constant only it read: the app compiles with `noUnusedLocals`, so a block whose factory nothing else calls could not be removed at all", () => {
  before(async function () {
    this.timeout(120_000);
    app = await createBoardFixture({
      compilerOptions: { noUnusedLocals: true },
    });
    empty = app.read(PAGE_FILE);
  });

  beforeEach(() => app.write(PAGE_FILE, empty));

  after(() => destroyFixture());

  it("removes the page's only card with its constant", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddBlock({
        page: PAGE,
        name: "card",
        type: "KpiCard",
        config: { title: "Card" },
      }),
      "add",
    );
    app.write(
      PAGE_FILE,
      app
        .read(PAGE_FILE)
        .replace('title: "Card"', "title: TITLE")
        .replace("@RegisterPage()", 'const TITLE = "Card";\n\n@RegisterPage()'),
    );

    expectOk(await RemoveBlock(`${PAGE}#card`), "remove");

    expect(app.read(PAGE_FILE)).to.not.match(/KpiCard|TITLE/);
  });

  it("removes the last card of a container and keeps the container", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddBlock({ page: PAGE, name: "row", type: "HStack", config: {} }),
      "add the row",
    );
    expectOk(
      await AddBlock({
        page: PAGE,
        parent: `${PAGE}#row`,
        name: "card",
        type: "KpiCard",
        config: { title: "Card" },
      }),
      "add the card",
    );

    expectOk(await RemoveBlock(`${PAGE}#row/card`), "remove");

    expect(app.read(PAGE_FILE)).to.not.contain("KpiCard");
    expect(app.read(PAGE_FILE)).to.contain("static row = HStack()");
  });
});
