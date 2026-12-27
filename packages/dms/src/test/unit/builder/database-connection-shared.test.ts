import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { ConfigureProject } from "../../../implementations/dms-builder";
import { removeDatabaseConnection } from "../../../implementations/dms-builder/engine";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import {
  connect,
  PASSWORD,
  tablesEntry,
} from "./helpers/database-connection-fixture";
import { moduleFolderExists } from "./helpers/module-manifest";
import { gitInit } from "./helpers/processes";
import { projectFile } from "./helpers/project-files";
import { refusalOf } from "./helpers/refusal";

const OP_TIMEOUT = 120_000;
const CONFIG_FILE = "antelope.config.ts";

let app: Fixture;

describe("removing a connection that shares something with the rest of the project", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture({ modules: ["dms-builder", "dms-assistant"] });
    gitInit(app.root);
    fs.writeFileSync(path.join(app.root, ".gitignore"), ".env\n");
    connect("erp", {
      op: "CreateLocalModule",
      id: "erp-tables",
      path: "modules/erp-tables",
      entry: tablesEntry("erp"),
      connection: "erp",
    });
  });

  after(destroyFixture);

  for (const folder of ["modules/erp-tables", "modules/erp-tables/addons"]) {
    it(`keeps everything when a module that stays has its files in ${folder} (fails on a removal that deletes the folder of another module)`, async () => {
      expectOk(
        await ConfigureProject([
          {
            op: "AddModule",
            id: "addons",
            entry: { source: { type: "local", path: folder } },
          },
        ]),
        "AddModule addons",
      );
      const config = projectFile(app.root, CONFIG_FILE);

      expect(refusalOf(removeDatabaseConnection("erp"))).to.include("addons");
      expect(
        refusalOf(removeDatabaseConnection("erp", { dryRun: true })),
      ).to.include("addons");

      expect(moduleFolderExists(app.root, "erp-tables")).to.equal(true);
      expect(projectFile(app.root, CONFIG_FILE)).to.equal(config);
      expect(projectFile(app.root, ".env")).to.include(PASSWORD);
    });
  }

  for (const { how, from, to } of [
    {
      how: "reads itself",
      from: "export default defineConfig({",
      to: "const erpUrl = process.env.BUILDER_DB_ERP_URL;\nexport default defineConfig({",
    },
    {
      how: "maps to another module too",
      from: '"modules.builder-db-erp.config.url"',
      to: '["modules.builder-db-erp.config.url", "modules.dms-builder.config.url"]',
    },
  ]) {
    it(`leaves the variable the configuration ${how} in .env (fails on a removal that takes every variable of the driver)`, () => {
      const config = projectFile(app.root, CONFIG_FILE);
      expect(config).to.include(from);
      fs.writeFileSync(
        path.join(app.root, CONFIG_FILE),
        config.replace(from, to),
      );
      expectOk(removeDatabaseConnection("erp"), "removeDatabaseConnection");
      expect(projectFile(app.root, CONFIG_FILE)).to.include(
        "BUILDER_DB_ERP_URL",
      );
      expect(projectFile(app.root, ".env")).to.include(PASSWORD);
    });
  }
});
