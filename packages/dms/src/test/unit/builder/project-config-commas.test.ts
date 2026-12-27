import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type { ProjectConfigStep } from "@antelopejs/interface-dms-builder";
import { ConfigureProject } from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";

const CONFIG_FILE = "antelope.config.ts";
const OP_TIMEOUT = 60_000;
const ADD: ProjectConfigStep = {
  op: "AddModule",
  id: "mail",
  entry: { source: { type: "local", path: "mail" } },
};
const REMOVE: ProjectConfigStep = { op: "RemoveModule", id: "old" };

let app: Fixture;

/** The configuration `step` leaves, from one whose `modules` holds `lines`. */
async function modulesAfter(
  lines: string,
  step: ProjectConfigStep,
): Promise<string> {
  const head = "export default {\n  modules: {\n";
  const tail = "  },\n};\n";
  fs.writeFileSync(path.join(app.root, CONFIG_FILE), head + lines + tail);
  expectOk(await ConfigureProject([step]), step.op);
  const config = projectFile(app.root, CONFIG_FILE);
  expect(config.startsWith(head) && config.endsWith(tail)).to.equal(true);
  return config.slice(head.length, -tail.length);
}

describe("adding or removing a module finds the comma of its neighbour wherever the author wrote it (fails on a search of the text right after the entry, which leaves a comma of its own and a configuration that does not parse)", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    app = createFixture();
  });

  after(destroyFixture);

  it("adds a module after one with a comment before its comma", async () => {
    expect(
      await modulesAfter('    app: { source: "a" } /* own */,\n', ADD),
    ).to.equal(
      '    app: { source: "a" } /* own */,\n    mail: {\n      source: {\n        type: "local",\n        path: "mail",\n      },\n    },\n',
    );
  });

  it("removes a module with a comment before its comma", async () => {
    expect(
      await modulesAfter("    old: {} /* unused */,\n    app: {},\n", REMOVE),
    ).to.equal("    app: {},\n");
  });

  it("removes the first, a middle and the last module of a list with leading commas", async () => {
    expect(
      await modulesAfter("      old: {}\n    , app: {}\n", REMOVE),
    ).to.equal("      app: {}\n");
    expect(
      await modulesAfter(
        "      app: {}\n    , old: {}\n    , mail: {}\n",
        REMOVE,
      ),
    ).to.equal("      app: {}\n    , mail: {}\n");
    expect(
      await modulesAfter("      app: {}\n    , old: {}\n", REMOVE),
    ).to.equal("      app: {}\n");
  });
});
