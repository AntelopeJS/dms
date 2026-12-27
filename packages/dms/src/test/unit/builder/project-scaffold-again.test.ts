import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  ConfigureProject,
  CreateCategory,
  CreateLocalModule,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";
import { refusalOf } from "./helpers/refusal";

const CONFIG_FILE = "antelope.config.ts";
const OP_TIMEOUT = 120_000;

let app: Fixture;

describe("scaffolding a local module at a path the builder has seen (fails on a check against the sources as the builder last read them, which throws)", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture({ modules: ["erp"] });
  });

  after(destroyFixture);

  it("scaffolds a module again once a person deleted it", async () => {
    const before = projectFile(app.root, CONFIG_FILE);
    const create = () => CreateLocalModule("reports", "modules/reports");
    expectOk(await create(), "CreateLocalModule");
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    fs.rmSync(path.join(app.root, "modules/reports"), { recursive: true });
    fs.writeFileSync(path.join(app.root, CONFIG_FILE), before);
    expectOk(await create(), "CreateLocalModule again");
  });

  it("refuses two modules of a batch at one path, on a dry run too", async () => {
    const steps = ["reports", "stats"].map((id) => ({
      op: "CreateLocalModule" as const,
      id,
      path: "modules/reports",
    }));
    for (const dryRun of [true, false]) {
      expect(refusalOf(await ConfigureProject(steps, { dryRun }))).to.include(
        'the batch creates two modules at "modules/reports"',
      );
    }
  });
});
