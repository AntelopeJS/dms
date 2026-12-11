import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { startBuilder } from "../../../builder";
import { getBuilderConfig, setBuilderConfig } from "../../../config";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { projectFile } from "./helpers/design-systems-harness";

const DRAFT_THEME = `${JSON.stringify({ roles: { primary: "violet" } }, null, 2)}\n`;

function projectPath(...parts: string[]): string {
  return path.join(path.dirname(designPath("")), ...parts);
}

function writeProjectFile(text: string, ...parts: string[]): void {
  fs.mkdirSync(path.dirname(projectPath(...parts)), { recursive: true });
  fs.writeFileSync(projectPath(...parts), text);
}

/** A mockup `shop` with a design draft, as 0.27 left it on disk: the draft's own theme and the base it followed. */
function writeDraftOf027(): void {
  writeProjectFile(
    `${JSON.stringify({ version: 1, title: "Shop", pages: [] })}\n`,
    "mockups",
    "shop",
    "spec.json",
  );
  writeProjectFile(
    DRAFT_THEME,
    "mockups",
    "shop",
    "design-draft",
    "theme.json",
  );
  writeProjectFile("{}\n", "mockups", "shop", "design-draft", "base.json");
}

describe("[unit] builder start with design drafts left by 0.27", function () {
  this.timeout(OP_TIMEOUT);

  const configured = getBuilderConfig();

  before(async () => {
    createDesignFixture();
    writeDraftOf027();
    setBuilderConfig({ ...configured, enabled: true });
    await startBuilder(false, "test");
  });

  after(async () => {
    setBuilderConfig(configured);
    await startBuilder(false, "test");
    destroyDesignFixture();
  });

  it("turns the draft into a design system with the draft's own files, and not the base it followed", () => {
    expect(
      projectFile("design-systems", "shop", "theme.json").toString("utf8"),
    ).to.equal(DRAFT_THEME);
    expect(
      fs.existsSync(projectPath("design-systems", "shop", "base.json")),
    ).to.equal(false);
  });

  it("points the mockup's spec at that system", () => {
    const spec = z
      .looseObject({ design: z.string().optional() })
      .parse(
        JSON.parse(
          projectFile("mockups", "shop", "spec.json").toString("utf8"),
        ),
      );
    expect(spec.design).to.equal("shop");
  });

  it("removes the draft folder, so nothing is left to read as a draft", () => {
    expect(
      fs.existsSync(projectPath("mockups", "shop", "design-draft")),
    ).to.equal(false);
  });
});
