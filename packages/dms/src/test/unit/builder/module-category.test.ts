import { expect } from "chai";
import {
  CreateCategory,
  ListCategories,
  ListPages,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture } from "./harness";

const OP_TIMEOUT = 60_000;

const SOURCE = `import {
  Category,
  PageController,
  RegisterModule,
  RegisterPage,
} from "@antelopejs/interface-dms/page";

export const shopModule = RegisterModule({
  id: "shop",
  title: "Shop",
  defaultCategory: { displayName: "Shop pages", urlSlug: "store" },
});

RegisterModule({ id: "depot", title: "Depot" });

export const shopTools = Category("tools", {
  displayName: "Tools",
  module: "shop",
});

export const depotTools = Category("tools", {
  displayName: "Tools",
  module: "depot",
});

@RegisterPage()
export class ShopDiagnosticsPage extends PageController("shop-diagnostics", {
  displayName: "Diagnostics",
  module: "shop",
  category: shopTools,
}) {}

@RegisterPage()
export class DepotDiagnosticsPage extends PageController("depot-diagnostics", {
  displayName: "Diagnostics",
  module: "depot",
  category: depotTools,
}) {}

export const shopRootTools = Category("tools", {
  displayName: "Tools",
  category: shopModule,
});

@RegisterPage()
export class ShopStockPage extends PageController("shop-stock", {
  displayName: "Stock",
  category: shopRootTools,
}) {}

@RegisterPage()
export class ShopAboutPage extends PageController("shop-about", {
  displayName: "About",
  category: shopModule,
}) {}
`;

async function listed(pageId: string) {
  const page = (await ListPages()).find(({ id }) => id === pageId);
  const category = (await ListCategories()).find(
    ({ ref }) => ref === page?.category,
  );
  return {
    ref: page?.ref,
    category: page?.category,
    parent: category?.parent,
  };
}

describe("a category declared with `module` and no `category`, or under the constant `RegisterModule` returns: the builder lists it inside that module, where the running DMS registers it", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    const app = createFixture();
    app.write("index.ts", SOURCE);
  });

  after(() => destroyFixture());

  it("lists it under the module's default category (fails when the scan ignores `module`, or files it at the module's root)", async () => {
    expect(await listed("shop-diagnostics")).to.deep.equal({
      ref: "/modules/shop/store/tools/shop-diagnostics",
      category: "modules.shop.pages.tools",
      parent: "modules.shop.pages",
    });
  });

  it("lists it under the root of a module with no default category (fails when the scan makes up a default one)", async () => {
    expect(await listed("depot-diagnostics")).to.deep.equal({
      ref: "/modules/depot/tools/depot-diagnostics",
      category: "modules.depot.tools",
      parent: "modules.depot",
    });
  });

  it("lists a category and a page under the module's constant at the module's root (fails when the scan does not know the constant, or files them in the default category)", async () => {
    expect(await listed("shop-stock")).to.deep.equal({
      ref: "/modules/shop/tools/shop-stock",
      category: "modules.shop.tools",
      parent: "modules.shop",
    });
    expect(await listed("shop-about")).to.deep.equal({
      ref: "/modules/shop/shop-about",
      category: "modules.shop",
      parent: "modules",
    });
  });
});

describe("a category created under a module's root or its default category, which no constant of the source declares", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    const app = createFixture();
    app.write(
      "index.ts",
      `import { RegisterModule } from "@antelopejs/interface-dms/page";

RegisterModule({
  id: "shop",
  title: "Shop",
  description: "Orders and stock",
  icon: "i-ph-storefront",
  defaultCategory: { displayName: "Shop pages" },
});
`,
    );
  });

  after(() => destroyFixture());

  for (const parent of ["modules.shop", "modules.shop.pages"]) {
    it(`is refused under ${parent} (fails when it is written under Pages and the ref answered does not exist)`, async () => {
      const before = await ListCategories();
      const result = await CreateCategory({
        name: `reports-${parent.split(".").length}`,
        displayName: "Reports",
        parent,
      });
      expect(result.ok ? result : result.error.code).to.equal("unsupported");
      expect(await ListCategories()).to.deep.equal(before);
    });
  }
});
