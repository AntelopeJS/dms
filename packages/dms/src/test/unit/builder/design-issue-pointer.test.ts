import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { recordProjectPath, resolveProjectPath } from "../../../config";
import {
  designSystemDirectory,
  designSystemNameSchema,
  updateDesign,
} from "../../../implementations/dms-builder/engine";
import { useDesignFixture } from "./helpers/design-harness";
import { invalidConfigIssues } from "./helpers/refusal";

const BAD_UPDATE = {
  action: "Break a token",
  tokens: { base: { ui: { bg: { $type: "typography", $value: {} } } } },
};

async function pointersOfRefusedWrite(system: string): Promise<string[]> {
  const directory = designSystemDirectory(designSystemNameSchema.parse(system));
  fs.mkdirSync(directory, { recursive: true });
  const result = await updateDesign(directory, system, BAD_UPDATE);
  return invalidConfigIssues(result).map((issue) => issue.pointer);
}

describe("the pointer of an issue on a design system write", function () {
  useDesignFixture(this);

  it("names design-systems/<name>/ for a named system", async () => {
    const pointers = await pointersOfRefusedWrite("brand");
    expect(pointers).to.have.length.greaterThan(0);
    for (const pointer of pointers) {
      expect(pointer).to.match(/^design-systems\/brand\//);
    }
  });

  it("names design/ for the default system", async () => {
    const pointers = await pointersOfRefusedWrite("default");
    expect(pointers).to.have.length.greaterThan(0);
    for (const pointer of pointers) expect(pointer).to.match(/^design\//);
  });

  it("names design/ for the default system of a project whose own folder is called design-systems (fails on a pointer read from the parent folder's name alone)", async () => {
    recordProjectPath(path.join(resolveProjectPath(), "design-systems"));
    const pointers = await pointersOfRefusedWrite("default");
    expect(pointers).to.have.length.greaterThan(0);
    for (const pointer of pointers) expect(pointer).to.match(/^design\//);
  });
});
