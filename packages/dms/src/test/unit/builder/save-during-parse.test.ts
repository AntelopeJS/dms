import path from "node:path";
import { mock } from "node:test";
import { expect } from "chai";
import {
  ConfigurePage,
  CreateCategory,
  CreatePage,
  GetPageStructure,
  ListPages,
  RefreshSourceIndex,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { saveAfterNextRead } from "./helpers/save-after-read";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;
let emitted = "";

function pageNamed(displayName: string): string {
  return emitted.replace('"Board"', JSON.stringify(displayName));
}

function savePageAfterNextRead(displayName: string): void {
  saveAfterNextRead(path.join(app.root, "src", PAGE_FILE), () =>
    app.write(PAGE_FILE, pageNamed(displayName)),
  );
}

async function listedName(): Promise<string | undefined> {
  return (await ListPages())[0]?.displayName;
}

describe("a page saved while the builder parses the project is read again by the next call: taken as already read, the old text stays listed and no write with the version just read is accepted", () => {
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
    emitted = app.read(PAGE_FILE);
  });

  beforeEach(async () => {
    app.write(PAGE_FILE, emitted);
    await RefreshSourceIndex();
  });

  afterEach(() => mock.restoreAll());

  after(() => destroyFixture());

  it("after the first parse of the project", async function () {
    this.timeout(OP_TIMEOUT);
    savePageAfterNextRead("Saved");
    expect(await listedName(), "the parse read the text before").to.equal(
      "Board",
    );
    mock.restoreAll();

    expect(await listedName()).to.equal("Saved");
    const { version } = expectOk(
      await GetPageStructure(PAGE),
      "GetPageStructure",
    );
    expectOk(
      await ConfigurePage(
        PAGE,
        { icon: "i-ph-coins" },
        { expectedVersion: version },
      ),
      "ConfigurePage with the version just read",
    );
  });

  it("after a parse of the files that changed", async function () {
    this.timeout(OP_TIMEOUT);
    expect(await listedName()).to.equal("Board");
    app.write(PAGE_FILE, pageNamed("First save"));
    savePageAfterNextRead("Second save");
    expect(await listedName(), "the parse read the first save").to.equal(
      "First save",
    );
    mock.restoreAll();

    expect(await listedName()).to.equal("Second save");
  });
});
