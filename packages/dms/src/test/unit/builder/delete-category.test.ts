import { expect } from "chai";
import {
  CreateCategory,
  DeleteCategory,
  ListCategories,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const CATEGORY_FILE = "shop.category.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;
let written = "";

async function projectRefs(): Promise<string[]> {
  const categories = await ListCategories();
  return categories
    .map(({ ref }) => ref)
    .filter((ref) => ref.startsWith("pages."));
}

describe("DeleteCategory removes one category and what only it read: taking the whole statement deletes the category declared beside it, and a constant left unread fails the typecheck", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async function () {
    this.timeout(120_000);
    app = createFixture({ compilerOptions: { noUnusedLocals: true } });
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    written = app.read(CATEGORY_FILE);
  });

  afterEach(() => destroyFixture());

  it("keeps the category declared in the same statement", async () => {
    app.write(
      CATEGORY_FILE,
      written.replace(
        /;\s*$/,
        `,\n  stockCategory = Category("stock", { displayName: "Stock", category: pagesCategory });\n`,
      ),
    );
    expect(await projectRefs()).to.have.members(["pages.shop", "pages.stock"]);

    expectOk(await DeleteCategory("pages.shop"), "DeleteCategory");

    expect(await projectRefs()).to.deep.equal(["pages.stock"]);
  });

  it("drops the import and the constant only the category read, and keeps the ones another export reads", async () => {
    app.write(
      "labels.ts",
      `export const SHOP = "Shop";\nexport const OPEN = true;\n`,
    );
    app.write(
      CATEGORY_FILE,
      `import { OPEN, SHOP } from "./labels";\n${written
        .replace(
          "export const shopCategory",
          `const ICON = "i-ph-shop";\n\nexport const isOpen = OPEN;\n\nexport const shopCategory`,
        )
        .replace(`"Shop"`, "SHOP, icon: ICON")}`,
    );

    expectOk(await DeleteCategory("pages.shop"), "DeleteCategory");

    expect(
      app
        .read(CATEGORY_FILE)
        .split("\n")
        .filter((line) => line !== ""),
    ).to.deep.equal([
      `import { OPEN } from "./labels";`,
      "export const isOpen = OPEN;",
    ]);
  });

  it("deletes the file once the category's own constant was all it held besides", async () => {
    app.write(
      CATEGORY_FILE,
      written
        .replace(
          "export const shopCategory",
          `const ICON = "i-ph-shop";\n\nexport const shopCategory`,
        )
        .replace(`"Shop"`, `"Shop", icon: ICON`),
    );

    expectOk(await DeleteCategory("pages.shop"), "DeleteCategory");

    expect(() => app.read(CATEGORY_FILE)).to.throw("ENOENT");
  });
});
