import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { connectionWiring } from "../../../implementations/dms-builder/engine";
import { destroyFixture, type Fixture } from "./harness";
import { withFileEdited } from "./helpers/project-files";
import {
  createConnectedErpFixture,
  DATABASE,
} from "./helpers/database-connection-fixture";

let app: Fixture;

/** What `ownsDriver` answers for a config whose `other` module takes its source from an imported constant. */
async function ownsDriverWhenImported(
  source: string,
): Promise<boolean | undefined> {
  const values = path.join(app.root, "values.ts");
  fs.writeFileSync(values, `export const SOURCE = "${source}";\n`);
  let answer: boolean | undefined;
  try {
    await withFileEdited(
      app.root,
      "antelope.config.ts",
      (config) =>
        `import { SOURCE } from "./values";\n${config.replace(
          /modules: \{/,
          `modules: {\n    other: { importOverrides: [{ interface: "${DATABASE}", source: SOURCE }] },`,
        )}`,
      () => {
        answer = connectionWiring("erp")?.ownsDriver;
      },
    );
  } finally {
    fs.rmSync(values, { force: true });
  }
  return answer;
}

describe("the wiring of a connection whose config imports a constant from another file", function () {
  this.timeout(120_000);

  before(() => {
    app = createConnectedErpFixture();
  });

  after(destroyFixture);

  it("reads an imported constant naming another source as the same constant in the config is read: no driver of this connection", async () => {
    expect(await ownsDriverWhenImported("elsewhere-driver")).to.equal(true);
  });

  it("reads an imported constant naming the driver as a module that reads through it", async () => {
    expect(await ownsDriverWhenImported("builder-db-erp")).to.equal(false);
  });
});
