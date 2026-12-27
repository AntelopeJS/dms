import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  CreateResource,
  GetResourceStructure,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const MODULE = "shop";

let app: Fixture;

/** Writes the module's customer into the project under another route, its classes named the same. */
function writeProjectCustomer(): void {
  const source = path.join(app.root, "modules", MODULE, "src", "customer");
  const target = path.join(app.root, "src", "customer");
  fs.cpSync(source, target, { recursive: true });
  const controller = app.read("customer/data-api.ts");
  expect(controller).to.contain("/api/customer");
  app.write(
    "customer/data-api.ts",
    controller.replace("/api/customer", "/api/crm/customer"),
  );
  app.write("index.ts", 'export * from "./customer";\n');
}

describe("a relation column onto a class whose name another module declares too: read by the name alone, it points at the first resource of that name", () => {
  before(function () {
    this.timeout(120_000);
    app = createFixture({ modules: [MODULE] });
  });

  after(() => destroyFixture());

  it("reads as the resource its file imports", async function () {
    this.timeout(120_000);
    expectOk(
      await CreateResource({
        name: "customer",
        module: MODULE,
        fields: [{ name: "title", dataType: { $dataType: "string" } }],
      }),
      "CreateResource customer",
    );
    const dataType = {
      $dataType: "relation",
      config: {
        dataApiController: { $ref: { resource: "customer" } },
        keyMapping: { label: "title" },
      },
    };
    expectOk(
      await CreateResource({
        name: "order",
        module: MODULE,
        fields: [{ name: "customer", dataType }],
      }),
      "CreateResource order",
    );
    writeProjectCustomer();

    const { fields } = expectOk(
      await GetResourceStructure("order"),
      "GetResourceStructure",
    );

    expect(fields[0].dataType).to.deep.equal(dataType);
  });
});
