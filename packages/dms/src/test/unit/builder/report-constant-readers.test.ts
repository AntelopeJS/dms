import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  GetResourceStructure,
  ListCategories,
  ListPages,
  ListResources,
  CreateResource,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 120_000;

let app: Fixture;

describe("[unit] builder readers that only report read a value written as a constant", () => {
  before(function () {
    this.timeout(OP_TIMEOUT);
    app = createFixture();
    fs.mkdirSync(path.join(app.root, "src", "board"));
    app.write(
      "board/category.ts",
      `import { Placeholder } from "@antelopejs/interface-dms/base";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  Category,
  PageController,
  RegisterModule,
  RegisterPage,
} from "@antelopejs/interface-dms/page";

const MODULE_ID = "shop";
const SECTION_TYPE = "label";
const CATEGORY_ID = "board";

RegisterModule({
  id: MODULE_ID,
  title: "Shop",
  icon: "i-ph-storefront",
  description: "A shop.",
});

export const boardCategory = Category(CATEGORY_ID, {
  displayName: "Board",
  type: SECTION_TYPE,
});

@RegisterPage()
export class ShopPage extends PageController(
  "front",
  { displayName: "Front", module: MODULE_ID },
  DefaultLayout({ fullWidth: true }),
) {
  static placeholder = Placeholder({ label: "Front" });
}
`,
    );
    app.write("index.ts", 'import "./board/category";\n\nexport {};\n');
  });

  after(() => destroyFixture());

  it("the scan reads a category's id and type, a module's id and a page's module from constants", async function () {
    this.timeout(OP_TIMEOUT);
    const categories = await ListCategories();
    expect(categories.find((entry) => entry.ref === "board")).to.include({
      section: true,
    });
    expect(categories.map((entry) => entry.ref)).to.include("modules.shop");
    const page = (await ListPages()).find((entry) => entry.id === "front");
    expect(page?.category).to.equal("modules.shop");
  });

  it("a resource's label, order and route read from constants", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await CreateResource({
        name: "order",
        displayName: "Order",
        fields: [
          {
            name: "status",
            label: "Status",
            dataType: { $dataType: "string" },
            order: 3,
          },
        ],
      }),
      "CreateResource",
    );
    const file = "order/data-api.ts";
    const source = app.read(file);
    expect(source).to.contain('name: "Status"');
    expect(source).to.contain("order: 3");
    app.write(
      file,
      `const STATUS_LABEL = "Status";\nconst STATUS_ORDER = 3;\n${source
        .replace('name: "Status"', "name: STATUS_LABEL")
        .replace("order: 3", "order: STATUS_ORDER")}`,
    );
    const structure = expectOk(
      await GetResourceStructure("order"),
      "GetResourceStructure",
    );
    const status = structure.fields.find((field) => field.name === "status");
    expect(status).to.include({ label: "Status", order: 3 });
  });

  it("the resource index reads a controller route from a constant", async function () {
    this.timeout(OP_TIMEOUT);
    const file = "order/data-api.ts";
    const source = app.read(file);
    const route = /Controller\(\s*"([^"]+)"/.exec(source)?.[1];
    expect(route, source).to.not.equal(undefined);
    app.write(
      file,
      `const ORDER_ROUTE = "${route}";\n${source.replace(`"${route}"`, "ORDER_ROUTE")}`,
    );
    const resources = await ListResources();
    expect(resources.find((entry) => entry.ref === "order")?.route).to.equal(
      route,
    );
  });
});
