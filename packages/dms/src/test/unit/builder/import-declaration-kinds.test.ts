import { expect } from "chai";
import {
  AddBlock,
  CreateCategory,
  CreatePage,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const BASE = '"@antelopejs/interface-dms/base"';
const VALUE_IMPORT = `import { KpiCard } from ${BASE};`;
const OP_TIMEOUT = 60_000;

let app: Fixture;
let emitted = "";

function writeImport(declaration: string, factory: string): void {
  expect(emitted, "the page imports its factory").to.contain(VALUE_IMPORT);
  app.write(
    PAGE_FILE,
    emitted
      .replace(VALUE_IMPORT, declaration)
      .replace("= KpiCard(", `= ${factory}(`),
  );
}

async function addStack(): Promise<string> {
  expectOk(
    await AddBlock({ page: PAGE, name: "stack", type: "VStack", config: {} }),
    "AddBlock",
  );
  return app.read(PAGE_FILE);
}

describe("a block added to a page that imports the module of its factory whole (`import * as`) or for its types only gets an import of its own: added to the author's declaration, the name throws or cannot be called", () => {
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
        config: { title: "Card" },
      }),
      "AddBlock",
    );
    emitted = app.read(PAGE_FILE);
  });

  after(() => destroyFixture());

  it("beside a namespace import", async function () {
    this.timeout(OP_TIMEOUT);
    writeImport(`import * as Dms from ${BASE};`, "Dms.KpiCard");
    const page = await addStack();
    expect(page).to.contain(`import * as Dms from ${BASE};`);
    expect(page).to.contain(`import { VStack } from ${BASE};`);
  });

  it("beside a type-only import", async function () {
    this.timeout(OP_TIMEOUT);
    const types = `import type { KpiCardProps } from ${BASE};`;
    const value =
      'import { KpiCard } from "@antelopejs/interface-dms/base/kpi-card";';
    writeImport(`${types}\n${value}`, "KpiCard");
    const page = await addStack();
    expect(page).to.contain(types);
    expect(page).to.contain(`import { VStack } from ${BASE};`);
  });

  it("in the value import that follows a type-only one", async function () {
    this.timeout(OP_TIMEOUT);
    const types = `import type { KpiCardProps } from ${BASE};`;
    writeImport(`${types}\n${VALUE_IMPORT}`, "KpiCard");
    const page = await addStack();
    expect(page).to.contain(types);
    expect(page).to.contain(`import { KpiCard, VStack } from ${BASE};`);
  });
});
