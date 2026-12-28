import { expect } from "chai";
import {
  AddQuery,
  CreateCategory,
  CreatePage,
  CreateResource,
  RemoveQuery,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "./harness";
import { editByHand, PAGE, PAGE_FILE } from "./helpers/query-shop";

const OP_TIMEOUT = 60_000;

let app: Fixture;

describe("a query removed from a page whose author uses the name of an import for something else: the app compiles with `noUnusedLocals`, so an import left behind refuses the removal (fails on a search that matches the text of a name)", function () {
  this.timeout(OP_TIMEOUT);

  before(async function () {
    this.timeout(120_000);
    app = createFixture({ compilerOptions: { noUnusedLocals: true } });
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreateResource({
        name: "order",
        fields: [{ name: "amount", dataType: { $dataType: "number" } }],
      }),
      "CreateResource",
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
      await AddQuery(PAGE, {
        name: "orders",
        resource: "order",
        template: "count",
        params: {},
      }),
      "AddQuery",
    );
    snapshotFixture();
  });

  beforeEach(() => {
    app = createFixture({ fromSnapshot: true });
  });

  after(destroyFixture);

  for (const [use, statement] of [
    ["a property", "export const verbs = { Get: 1 };"],
    ["a parameter", "export const echo = (Get: string) => Get;"],
  ]) {
    it(`is removed with the import when the name is ${use}`, async () => {
      editByHand(
        app,
        PAGE_FILE,
        "@RegisterPage()",
        `${statement}\n\n@RegisterPage()`,
      );
      expectOk(await RemoveQuery(`${PAGE}@orders`), "RemoveQuery");
      expect(app.read(PAGE_FILE))
        .to.include(statement)
        .and.not.include("interface-api");
    });
  }

  it("keeps an import the author still uses", async () => {
    editByHand(
      app,
      PAGE_FILE,
      "@RegisterPage()",
      "export const verb = Get;\n\n@RegisterPage()",
    );
    expectOk(await RemoveQuery(`${PAGE}@orders`), "RemoveQuery");
    expect(app.read(PAGE_FILE)).to.match(/import \{ Get \} from/);
  });
});
