import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type { LocalModuleRoot } from "@antelopejs/interface-dms-builder";
import {
  ComposePage,
  ConfigureProject,
  CreatePage,
  GetPageStructure,
  ListPages,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";

const OP_TIMEOUT = 120_000;
const TAKEN = "taken";

const FLEET: LocalModuleRoot = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  description: "Vehicles and the drivers who use them.",
};

const TAKEN_SOURCE = `import { RegisterModule } from "@antelopejs/interface-dms/page";

RegisterModule({
  id: "${TAKEN}",
  title: "Taken",
  icon: "i-ph-lock",
  description: "A module the project already registers.",
});
`;

/** The project as its own and only local module, so the builder's project keeps its `rootDir`. */
const PROJECT_CONFIG = `import { defineConfig } from "@antelopejs/interface-core/config";

export default defineConfig({
  name: "fixture",
  modules: {
    app: { source: { type: "local", path: "." } },
  },
});
`;

let app: Fixture;

function createFleet(root: LocalModuleRoot = FLEET) {
  return ConfigureProject([
    {
      op: "CreateLocalModule",
      id: root.id,
      path: `modules/${root.id}`,
      root,
    },
  ]);
}

describe("a local module created with a DMS module root, in a project with no other local module: the module registers the root and a page under that root is written into it, since a module a mockup declares must exist as a real module that holds its pages", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture();
    fs.writeFileSync(path.join(app.root, "antelope.config.ts"), PROJECT_CONFIG);
  });

  after(destroyFixture);

  it("writes the module's entry as a local source, the root in a file of its own and an entry that imports it (fails when the root is dropped or the module is not wired in antelope.config.ts)", async () => {
    expectOk(await createFleet(), "CreateLocalModule with a root");
    const config = projectFile(app.root, "antelope.config.ts");
    expect(config).to.match(
      /fleet: \{\s+source: \{\s+type: "local",\s+path: "modules\/fleet"/,
    );
    expect(projectFile(app.root, "modules/fleet/src/module.ts")).to.equal(
      `import { RegisterModule } from "@antelopejs/interface-dms/page";

RegisterModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  description: "Vehicles and the drivers who use them.",
});
`,
    );
    expect(projectFile(app.root, "modules/fleet/src/index.ts")).to.equal(
      `import "./module";

export function construct(): void {}

export async function start(): Promise<void> {}
`,
    );
  });

  it("writes the entry file of a module with no root as it always was (fails when a module with no root gains a RegisterModule call)", async () => {
    expectOk(
      await ConfigureProject([
        { op: "CreateLocalModule", id: "plain", path: "modules/plain" },
      ]),
      "CreateLocalModule without a root",
    );
    expect(projectFile(app.root, "modules/plain/src/index.ts")).to.equal(
      "export function construct(): void {}\n\nexport async function start(): Promise<void> {}\n",
    );
  });

  it("writes a page created under the root, with no module named, into the module that registers it, imported after the root (fails when the page lands in the project's own module, misses /modules/fleet, or loads before RegisterModule runs)", async () => {
    expectOk(await createFleet(), "CreateLocalModule with a root");
    expectOk(
      await CreatePage({
        name: "vehicles",
        displayName: "Vehicles",
        category: "modules.fleet",
      }),
      "CreatePage under the root",
    );
    const page = projectFile(app.root, "modules/fleet/src/vehicles.ts");
    expect(page).to.include('module: "fleet"');
    expect(
      projectFile(app.root, "modules/fleet/src/index.ts").match(
        /^import "\.\/\w+";$/gm,
      ),
    ).to.deep.equal(['import "./module";', 'import "./vehicles";']);
    expect(fs.existsSync(path.join(app.root, "src", "vehicles.ts"))).to.equal(
      false,
    );
    const listed = (await ListPages()).find(
      (candidate) => candidate.id === "vehicles",
    );
    expect(listed?.ref).to.equal("/modules/fleet/vehicles");
    expect(listed?.sourceModule).to.equal("fleet");
    expectOk(
      await GetPageStructure("/modules/fleet/vehicles"),
      "GetPageStructure of the page in the module",
    );
  });

  it("writes a composed page created under the root into the module that registers it (fails when ComposePage keeps the project's own module as its default)", async () => {
    expectOk(await createFleet(), "CreateLocalModule with a root");
    expectOk(
      await ComposePage({
        create: {
          name: "drivers",
          displayName: "Drivers",
          category: "modules.fleet",
        },
        blocks: [
          { name: "period", type: "PeriodSelector", slot: "main", config: {} },
        ],
      }),
      "ComposePage under the root",
    );
    expect(projectFile(app.root, "modules/fleet/src/drivers.ts")).to.include(
      'module: "fleet"',
    );
  });

  it("refuses a root whose id is not a slug, and leaves the configuration and the folder as they were (fails when an id that cannot be a path segment is written)", async () => {
    const before = projectFile(app.root, "antelope.config.ts");
    const result = await createFleet({ ...FLEET, id: "Fleet Ops" });
    expect(result.ok).to.equal(false);
    expect(!result.ok && result.error.code).to.equal("invalid_config");
    expect(projectFile(app.root, "antelope.config.ts")).to.equal(before);
    expect(fs.existsSync(path.join(app.root, "modules/fleet"))).to.equal(false);
  });

  it("refuses a root whose id a RegisterModule call of the project already registers, and leaves the configuration and the folder as they were (fails when a second root with that id is written, which throws at startup)", async () => {
    fs.writeFileSync(path.join(app.root, "src", `${TAKEN}.ts`), TAKEN_SOURCE);
    const before = projectFile(app.root, "antelope.config.ts");
    const result = await ConfigureProject([
      {
        op: "CreateLocalModule",
        id: "fleet",
        path: "modules/fleet",
        root: { ...FLEET, id: TAKEN },
      },
    ]);
    expect(result.ok).to.equal(false);
    expect(!result.ok && result.error.code).to.equal("invalid_config");
    expect(projectFile(app.root, "antelope.config.ts")).to.equal(before);
    expect(fs.existsSync(path.join(app.root, "modules/fleet"))).to.equal(false);
  });
});
