import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type { CreateLocalModuleStep } from "@antelopejs/interface-dms-builder";
import { ConfigureProject } from "../../../implementations/dms-builder";
import { contentVersion } from "../../../implementations/dms-builder/engine";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";

const CONFIG_FILE = "antelope.config.ts";
const OP_TIMEOUT = 60_000;
const MODULE_PATH = "modules/reports";
const SAVED = "// saved by the editor\n";

let app: Fixture;

/** A step that makes an editor save the configuration when the builder, which has read it by then, first reads the step's path. */
function stepWithSave(): CreateLocalModuleStep {
  let saved = false;
  return {
    op: "CreateLocalModule",
    id: "reports",
    get path() {
      if (!saved) {
        saved = true;
        fs.appendFileSync(path.join(app.root, CONFIG_FILE), SAVED);
      }
      return MODULE_PATH;
    },
  };
}

describe("an outside save of the configuration between a step's read and its write: the step refuses as `stale` and leaves the save on disk (fails on a write that does not compare)", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    app = createFixture({ modules: ["erp"] });
  });

  after(destroyFixture);

  it("keeps the save, scaffolds nothing, and takes the same step again", async () => {
    const outside = projectFile(app.root, CONFIG_FILE) + SAVED;
    const step = stepWithSave();
    expect(await ConfigureProject([step])).to.deep.equal({
      ok: false,
      error: {
        code: "stale",
        ref: path.join(app.root, CONFIG_FILE),
        currentVersion: contentVersion(outside),
      },
    });
    expect(projectFile(app.root, CONFIG_FILE)).to.equal(outside);
    expect(fs.existsSync(path.join(app.root, MODULE_PATH))).to.equal(false);
    expectOk(await ConfigureProject([step]), "the same step again");
    expect(projectFile(app.root, CONFIG_FILE)).to.include(SAVED);
  });
});
