import { expect } from "chai";
import fs from "node:fs";
import path from "node:path";
import {
  ConfigurePage,
  ListPages,
  RefreshSourceIndex,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;
const PAGE_FILE = "shop/board/page.ts";
const MOVED_FILE = "stock/board/page.ts";

let app: Fixture;

function put(relativePath: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(app.root, "src", relativePath)), {
    recursive: true,
  });
  app.write(relativePath, text);
}

function categoryFile(id: string): string {
  return `import { RootCategory } from "@antelopejs/interface-dms/page";

export const ${id}Category = RootCategory("${id}", { displayName: "${id}" });
`;
}

function pageClass(id: string, category: string): string {
  return `
@RegisterPage()
export class ${id}Page extends PageController(
  "${id}",
  { displayName: "${id}", ${category} },
  DefaultLayout({ fullWidth: true }),
) {}
`;
}

/** The page file under `shop`, beside a `stock` category with a barrel of its own. */
async function writeShop(categoryImport: string, ...pages: string[]) {
  put("shop/category.ts", categoryFile("shop"));
  put("stock/category.ts", categoryFile("stock"));
  put(
    "shop/index.ts",
    'export * from "./board/page";\nexport * from "./category";\n',
  );
  put("stock/index.ts", 'export * from "./category";\n');
  put("index.ts", 'export * from "./shop";\nexport * from "./stock";\n');
  put(
    PAGE_FILE,
    `import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
${categoryImport}
${pages.join("")}`,
  );
  await RefreshSourceIndex();
}

async function pageRefs(): Promise<string[]> {
  return (await ListPages()).map(({ ref }) => ref).sort();
}

describe("a page moved to another category: only the page asked for moves, whatever else its file holds and however it spells its category, and a file already in the way is refused rather than thrown on", () => {
  beforeEach(() => {
    app = createFixture();
  });

  after(() => destroyFixture());

  it("moves the second page of a file, and leaves the first with its file", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop(
      'import { shopCategory } from "../category";',
      pageClass("board", "category: shopCategory"),
      pageClass("report", "category: shopCategory"),
    );

    const { ref } = expectOk(
      await ConfigurePage("/shop/report", { category: "stock" }),
      "move",
    );

    expect(ref).to.equal("/stock/report");
    expect(await pageRefs()).to.deep.equal(["/shop/board", "/stock/report"]);
    expect(app.exists(PAGE_FILE)).to.equal(true);
  });

  for (const [spelling, categoryImport, option] of [
    [
      "a shorthand",
      'import { shopCategory as category } from "../category";',
      "category",
    ],
    [
      "a member of a namespace import",
      'import * as shop from "../category";',
      "category: shop.shopCategory",
    ],
    [
      "a name in parentheses",
      'import { shopCategory } from "../category";',
      "category: (shopCategory)",
    ],
  ]) {
    it(`lists and moves a page whose category is ${spelling}`, async function () {
      this.timeout(OP_TIMEOUT);
      await writeShop(categoryImport, pageClass("board", option));
      expect(await pageRefs()).to.deep.equal(["/shop/board"]);

      expectOk(
        await ConfigurePage("/shop/board", { category: "stock" }),
        "move",
      );

      expect(await pageRefs()).to.deep.equal(["/stock/board"]);
      expect(app.exists(PAGE_FILE)).to.equal(false);
    });
  }

  it("moves a page that names no category yet", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop("", pageClass("board", ""));

    expectOk(await ConfigurePage("/board", { category: "stock" }), "move");

    expect(await pageRefs()).to.deep.equal(["/stock/board"]);
  });

  it("answers the ref of a page whose address is its urlSlug, and refuses one whose address is taken (fails when the ref is built from the page's id)", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop(
      'import { shopCategory } from "../category";\nimport { stockCategory } from "../../stock/category";',
      pageClass("board", 'category: shopCategory, urlSlug: "wall"'),
      pageClass("report", 'category: shopCategory, urlSlug: "taken"'),
      pageClass("other", 'category: stockCategory, urlSlug: "taken"'),
    );

    const moved = await ConfigurePage("/shop/wall", { category: "stock" });
    const refused = await ConfigurePage("/shop/taken", { category: "stock" });

    expect(expectOk(moved, "move").ref).to.equal("/stock/wall");
    expect(moved.ok && moved.warnings?.[0]?.message).to.include("/stock/wall");
    expect(!refused.ok && refused.error.code).to.equal("duplicate_name");
    expect(await pageRefs()).to.deep.equal([
      "/shop/taken",
      "/stock/taken",
      "/stock/wall",
    ]);
  });

  it("moves a page whose id is a constant with its file (fails when only a string literal names a page)", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop(
      'import { shopCategory } from "../category";\n\nconst PAGE_ID = "board";',
      pageClass("board", "category: shopCategory").replace(
        '"board"',
        "PAGE_ID",
      ),
    );

    expectOk(await ConfigurePage("/shop/board", { category: "stock" }), "move");

    expect(await pageRefs()).to.deep.equal(["/stock/board"]);
    expect(app.read(MOVED_FILE)).to.include("category: stockCategory");
    expect(app.exists(PAGE_FILE)).to.equal(false);
  });

  it("lists a page under a DMS category imported by another name", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop(
      'import { settingsCategory } from "@antelopejs/interface-dms/page";',
      pageClass("board", "category: settingsCategory"),
    );
    const named = await pageRefs();
    expect(named).to.deep.equal(["/settings/board"]);
    await writeShop(
      'import { settingsCategory as settings } from "@antelopejs/interface-dms/page";',
      pageClass("board", "category: settings"),
    );

    expect(await pageRefs()).to.deep.equal(named);
  });

  it("refuses a move onto a file that is already there", async function () {
    this.timeout(OP_TIMEOUT);
    await writeShop(
      'import { shopCategory } from "../category";',
      pageClass("board", "category: shopCategory"),
    );
    put(MOVED_FILE, "export const kept = 1;\n");

    const result = await ConfigurePage("/shop/board", { category: "stock" });

    expect(!result.ok && result.error.code).to.equal("duplicate_name");
    expect(app.read(MOVED_FILE)).to.equal("export const kept = 1;\n");
    expect(await pageRefs()).to.deep.equal(["/shop/board"]);
  });
});
