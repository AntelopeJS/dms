import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { ConfigureProject } from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";
import { refusalOf } from "./helpers/refusal";

const CONFIG_FILE = "antelope.config.ts";
const MODULES = `  modules: {
    old: { source: { type: "local", path: "old" } },
    app: { source: { type: "local", path: "." } },
  },
`;
const MODULES_AFTER = `  modules: {
    app: { source: { type: "local", path: "." } },
  },
`;

let app: Fixture;

function configOf(modules: string, rest: string): string {
  return `export default {\n${modules}${rest}};\n`;
}

async function removeOld(rest: string) {
  fs.writeFileSync(path.join(app.root, CONFIG_FILE), configOf(MODULES, rest));
  return ConfigureProject([{ op: "RemoveModule", id: "old" }]);
}

describe("removing a module takes every override that names it: one left behind gives core a module with no source, and the project no longer loads", function () {
  this.timeout(60_000);

  before(() => {
    app = createFixture();
  });

  after(destroyFixture);

  it("takes its paths out of a list, and the variable whose list it empties", async () => {
    expectOk(
      await removeOld(`  envOverrides: {
    SHARED_URL: ["modules.old.config.url", "modules.app.config.url"],
    OLD_KEYS: ["modules.old.config.a", "modules.old.config.b"],
    OLDER_URL: "modules.older.config.url",
  },
`),
      "RemoveModule",
    );
    expect(projectFile(app.root, CONFIG_FILE)).to.equal(
      configOf(
        MODULES_AFTER,
        `  envOverrides: {
    SHARED_URL: ["modules.app.config.url"],
    OLDER_URL: "modules.older.config.url",
  },
`,
      ),
    );
  });

  it("takes its entry and its overrides out of each environment", async () => {
    expectOk(
      await removeOld(`  environments: {
    staging: {
      modules: {
        old: { config: { debug: true } },
        app: { config: { debug: true } },
      },
    },
    "production": {
      envOverrides: {
        OLD_URL: "modules.old.config.url",
        APP_URL: "modules.app.config.url",
      },
    },
  },
`),
      "RemoveModule",
    );
    expect(projectFile(app.root, CONFIG_FILE)).to.equal(
      configOf(
        MODULES_AFTER,
        `  environments: {
    staging: {
      modules: {
        app: { config: { debug: true } },
      },
    },
    "production": {
      envOverrides: {
        APP_URL: "modules.app.config.url",
      },
    },
  },
`,
      ),
    );
  });

  it("refuses when an environment is code that may name it", async () => {
    const rest = "  environments: { staging: stagingConfig },\n";
    expect(refusalOf(await removeOld(rest))).to.include("staging");
    expect(projectFile(app.root, CONFIG_FILE)).to.equal(
      configOf(MODULES, rest),
    );
  });
});
