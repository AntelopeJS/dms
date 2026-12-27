import { expect } from "chai";
import {
  AddModule,
  ConfigureModule,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";
import { refusalOf } from "./helpers/refusal";

const OP_TIMEOUT = 60_000;

let app: Fixture;

function readConfig(): string {
  return projectFile(app.root, "antelope.config.ts");
}

describe("a configuration step with a value that has no literal of its own", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture({ modules: ["erp"] });
  });

  after(destroyFixture);

  it("leaves out an undefined value and writes the others (fails on a writer that prints every value)", async () => {
    expectOk(
      await ConfigureModule("erp", {
        config: { tenant: undefined, mode: "external" },
      }),
      "ConfigureModule",
    );
    expect(readConfig())
      .to.include('mode: "external"')
      .and.not.include("tenant");
  });

  it("refuses a variable for a module whose id holds a dot, and writes nothing (fails on a path core splits into another module's)", async () => {
    const before = readConfig();
    const refused = await AddModule("erp.eu", {
      source: { type: "package", package: "erp", version: "1.0.0" },
      env: { url: "ERP_URL" },
    });
    expect(refusalOf(refused)).to.include("erp.eu").and.to.include("dot");
    expect(readConfig()).to.equal(before);
  });
});
