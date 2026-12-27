import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type { ModuleEntryInput } from "@antelopejs/interface-dms-builder";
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

const CONFIG_FILE = "antelope.config.ts";
const OP_TIMEOUT = 60_000;
const PINNED = `importOverrides: [
        // Billing reads through the replica: do not change.
        { interface: "i-a", source: "s-a" },
      ],`;

let app: Fixture;

function writeConfig(members: string): string {
  const text = `export default {\n  modules: {\n    app: {\n      ${members}\n    },\n  },\n};\n`;
  fs.writeFileSync(path.join(app.root, CONFIG_FILE), text);
  return text;
}

async function configureApp(entry: ModuleEntryInput): Promise<string> {
  expectOk(await ConfigureModule("app", entry), "ConfigureModule");
  return projectFile(app.root, CONFIG_FILE);
}

describe("a configuration step keeps the author's comments on the code they are about (fails on a writer that prints an object or a list again from its values)", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    app = createFixture();
  });

  after(destroyFixture);

  it("keeps the comments of an object it adds the first key to", async () => {
    writeConfig('config: {\n        // tenant: "eu" or "us"\n      },');
    expect(await configureApp({ config: { mode: "external" } })).to.include(
      '      config: {\n        // tenant: "eu" or "us"\n        mode: "external",\n      },\n',
    );
  });

  it("keeps the comments of an object written on one line", async () => {
    writeConfig("config: { /* ms */ wait: 1 /* short */, max: 2, /* end */ },");
    expect(await configureApp({ config: { mode: "external" } })).to.include(
      '      config: {\n        /* ms */ wait: 1 /* short */,\n        max: 2,\n        /* end */\n        mode: "external",\n      },\n',
    );
  });

  it("leaves a comment after an entry on that entry's line", async () => {
    fs.writeFileSync(
      path.join(app.root, CONFIG_FILE),
      "export default {\n  modules: {\n    app: {}, // the project's own module\n  },\n};\n",
    );
    expectOk(
      await AddModule("mail", { source: { type: "local", path: "mail" } }),
      "AddModule",
    );
    expect(projectFile(app.root, CONFIG_FILE)).to.include(
      "    app: {}, // the project's own module\n    mail: {\n",
    );
  });

  it("leaves the overrides as written when it adds none", async () => {
    const before = writeConfig(PINNED);
    expect(
      await configureApp({
        importOverrides: [{ interface: "i-a", source: "s-a" }],
      }),
    ).to.equal(before);
  });

  it("adds an override and an interface to a commented list", async () => {
    writeConfig(
      `${PINNED}\n      disabledExports: [\n        // the raw client\n        "x",\n      ],`,
    );
    const config = await configureApp({
      importOverrides: [{ interface: "i-b", source: "s-b" }],
      disabledExports: ["y"],
    });
    expect(config)
      .to.include(
        '        // Billing reads through the replica: do not change.\n        { interface: "i-a", source: "s-a" },\n',
      )
      .and.to.include('interface: "i-b"')
      .and.to.include(
        '        // the raw client\n        "x",\n        "y",\n',
      );
  });

  it("loads .env below a comment that ends the last import's line", async () => {
    const own = 'import "./setup"; // before anything else\n';
    fs.writeFileSync(
      path.join(app.root, CONFIG_FILE),
      `${own}\nexport default {\n  modules: {\n    app: {},\n  },\n};\n`,
    );
    expect(await configureApp({ env: { url: "APP_URL" } }))
      .to.include(own)
      .and.to.include("loadEnvFile");
  });
});
