import { expect } from "chai";
import {
  ListPages,
  ListResources,
  MapResources,
} from "../../../implementations/dms-builder";
import { createFixture, expectOk, type Fixture } from "./harness";
import {
  connectCatalog,
  listing,
  mappingOf,
  removeCatalog,
  textTable,
} from "./helpers/mapped-catalog";
import { projectFile } from "./helpers/project-files";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

const BARREL = `modules/${MODULE}/src/index.ts`;

let app: Fixture;

async function mappedTables(): Promise<string[]> {
  return (await ListResources()).map((resource) => resource.tableName).sort();
}

describe("mapping tables whose names give no folder or one folder for two: a mapping that writes them as they come overwrites the files of another table or of the module", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture({ modules: [MODULE] });
  });

  after(removeCatalog);

  it("gives each table named without a Latin letter or digit its own resource and page", async () => {
    connectCatalog([
      textTable("продажи", "заказы", ["a"]),
      textTable("продажи", "клиенты", ["b"]),
    ]);
    const mapped = expectOk(
      await MapResources(
        mappingOf([
          listing("продажи.заказы", ["a"], { className: "Zakaz" }),
          listing("продажи.клиенты", ["b"], { className: "Klient" }),
        ]),
      ),
      "MapResources",
    );
    expect(await mappedTables()).to.deep.equal(["заказы", "клиенты"]);
    expect(await ListPages()).to.have.length(2);
    const files = mapped.resources.flatMap((resource) => resource.files);
    expect(new Set(files).size, files.join(", ")).to.equal(6);
    expect(files.some((file) => file.endsWith(BARREL))).to.equal(false);
  });

  it("keeps what the module's entry exports", async () => {
    connectCatalog([textTable("продажи", "заказы", ["a"])]);
    app.write(`../${BARREL}`, 'export const KEPT = "written by hand";\n');
    expectOk(
      await MapResources(
        mappingOf([listing("продажи.заказы", ["a"], { className: "Zakaz" })]),
      ),
      "MapResources",
    );
    expect(projectFile(app.root, BARREL)).to.include("KEPT");
  });
});
