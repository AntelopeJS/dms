import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type { DesignUpdate } from "@antelopejs/interface-dms-builder";
import { UpdateDesign } from "../../../implementations/dms-builder";
import {
  compiledValues,
  compileProjectDesign,
  listDesignSystems,
  migrateDesignDrafts,
} from "../../../implementations/dms-builder/engine";
import { parseSpec } from "../../../mockup";
import { z } from "zod";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { SVG_LOGO } from "./helpers/design-logos-harness";
import {
  createMockup,
  folderSnapshot,
  projectFile,
  projectPath,
} from "./helpers/design-systems-harness";

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

async function setRole(palette: string): Promise<void> {
  expectOk(
    await UpdateDesign(update({ theme: { roles: { primary: palette } } })),
    "UpdateDesign",
  );
}

function writeProjectFile(text: string, ...parts: string[]): void {
  fs.mkdirSync(path.dirname(projectPath(...parts)), { recursive: true });
  fs.writeFileSync(projectPath(...parts), text);
}

function writeDraftOf027(
  mockup: string,
  palette: string,
  logos: Record<string, string> = {},
): void {
  const theme = {
    roles: { primary: palette },
    ...(Object.keys(logos).length > 0 && {
      brand: { logo: { default: { light: Object.keys(logos)[0] } } },
    }),
  };
  writeProjectFile(
    `${JSON.stringify(theme, null, 2)}\n`,
    "mockups",
    mockup,
    "design-draft",
    "theme.json",
  );
  writeProjectFile("{}\n", "mockups", mockup, "design-draft", "base.json");
  for (const [file, text] of Object.entries(logos)) {
    writeProjectFile(text, "mockups", mockup, "design-draft", file);
  }
}

function compiledAt(...parts: string[]) {
  const compiled = compileProjectDesign(projectPath(...parts));
  if (compiled === undefined)
    throw new Error(`${parts.join("/")} compiles to nothing`);
  return compiledValues(compiled);
}

function specKeys(mockup: string): string[] {
  return Object.keys(
    z
      .looseObject({})
      .parse(
        JSON.parse(
          projectFile("mockups", mockup, "spec.json").toString("utf8"),
        ),
      ),
  );
}

function specOf(mockup: string) {
  const read = parseSpec(
    projectFile("mockups", mockup, "spec.json").toString("utf8"),
  );
  if (!read.ok) throw new Error(`${mockup}'s spec does not parse`);
  return read.spec;
}

interface Project {
  shopValues: ReturnType<typeof compiledAt>;
  kioskValues: ReturnType<typeof compiledAt>;
  designBefore: Map<string, string>;
  plainSpec: Buffer;
}

async function prepareProject(): Promise<Project> {
  createDesignFixture();
  for (const mockup of ["shop", "kiosk", "plain"]) createMockup(mockup);
  await setRole("emerald");
  writeDraftOf027("shop", "violet", { "brand/logo.svg": SVG_LOGO });
  writeDraftOf027("kiosk", "amber");
  return {
    shopValues: compiledAt("mockups", "shop", "design-draft"),
    kioskValues: compiledAt("mockups", "kiosk", "design-draft"),
    designBefore: folderSnapshot("design"),
    plainSpec: projectFile("mockups", "plain", "spec.json"),
  };
}

describe("the migration of design drafts into design systems", function () {
  this.timeout(OP_TIMEOUT);

  let project: Project;

  beforeEach(async () => {
    project = await prepareProject();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("answers the migrated mockups in order, each with the system named after it", () => {
    expect(migrateDesignDrafts()).to.deep.equal([
      { mockup: "kiosk", system: "kiosk" },
      { mockup: "shop", system: "shop" },
    ]);
  });

  it("lists default on the platform over design/, then kiosk and shop off it, under design-systems/", () => {
    migrateDesignDrafts();
    expect(listDesignSystems()).to.deep.equal([
      { name: "default", directory: projectPath("design"), platform: true },
      {
        name: "kiosk",
        directory: projectPath("design-systems", "kiosk"),
        platform: false,
      },
      {
        name: "shop",
        directory: projectPath("design-systems", "shop"),
        platform: false,
      },
    ]);
  });

  it("makes each system compile to the values its own draft compiled to, not design/'s or the other draft's", () => {
    expect(project.shopValues).to.not.deep.equal(project.kioskValues);
    migrateDesignDrafts();
    expect(compiledAt("design-systems", "shop")).to.deep.equal(
      project.shopValues,
    );
    expect(compiledAt("design-systems", "kiosk")).to.deep.equal(
      project.kioskValues,
    );
  });

  it("moves the draft's logo file into the system's brand/ folder, bytes unchanged", () => {
    const logos = folderSnapshot("mockups", "shop", "design-draft", "brand");
    expect(logos.size).to.equal(1);
    migrateDesignDrafts();
    expect(folderSnapshot("design-systems", "shop", "brand")).to.deep.equal(
      logos,
    );
    expect(folderSnapshot("design-systems", "kiosk", "brand").size).to.equal(0);
  });

  it("moves the files its author put in folders of brand/ and fonts/ (fails on a migration that takes only the files right under them, and deletes the others with the draft)", () => {
    createMockup("nested");
    writeDraftOf027("nested", "teal", {
      "brand/marks/logo.svg": SVG_LOGO,
      "fonts/inter/latin/regular.woff2": "a font",
    });
    const draft = ["mockups", "nested", "design-draft"];
    const logos = folderSnapshot(...draft, "brand");
    const fonts = folderSnapshot(...draft, "fonts");
    expect([logos.size, fonts.size]).to.deep.equal([1, 1]);
    migrateDesignDrafts();
    expect(folderSnapshot("design-systems", "nested", "brand")).to.deep.equal(
      logos,
    );
    expect(folderSnapshot("design-systems", "nested", "fonts")).to.deep.equal(
      fonts,
    );
  });

  it("points each migrated spec at its system, keeping the spec valid and the other keys in place", () => {
    migrateDesignDrafts();
    expect(specOf("shop").design).to.equal("shop");
    expect(specOf("kiosk").design).to.equal("kiosk");
    const text = projectFile("mockups", "shop", "spec.json").toString("utf8");
    expect(specKeys("shop")).to.deep.equal([
      "version",
      "title",
      "design",
      "pages",
    ]);
    expect(text.endsWith("\n")).to.equal(true);
  });

  it("leaves the spec of a mockup with no draft byte for byte as it was", () => {
    migrateDesignDrafts();
    expect(
      projectFile("mockups", "plain", "spec.json").equals(project.plainSpec),
    ).to.equal(true);
  });

  it("removes the draft folders and leaves design/ byte for byte as it was", () => {
    migrateDesignDrafts();
    expect(
      fs.existsSync(projectPath("mockups", "shop", "design-draft")),
    ).to.equal(false);
    expect(
      fs.existsSync(projectPath("mockups", "kiosk", "design-draft")),
    ).to.equal(false);
    expect(folderSnapshot("design")).to.deep.equal(project.designBefore);
  });

  it("finds nothing the second time and changes no file", () => {
    migrateDesignDrafts();
    const after = folderSnapshot("");
    expect(migrateDesignDrafts()).to.deep.equal([]);
    expect(folderSnapshot("")).to.deep.equal(after);
  });
});

describe("the migration of design drafts it leaves alone or renames", function () {
  this.timeout(OP_TIMEOUT);

  let project: Project;

  beforeEach(async () => {
    project = await prepareProject();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("gives a mockup named default the system default-2, never writing design/", () => {
    createMockup("default");
    writeDraftOf027("default", "rose");
    expect(migrateDesignDrafts()).to.deep.include({
      mockup: "default",
      system: "default-2",
    });
    expect(specOf("default").design).to.equal("default-2");
    expect(fs.existsSync(projectPath("design-systems", "default"))).to.equal(
      false,
    );
    expect(folderSnapshot("design")).to.deep.equal(project.designBefore);
  });

  it("gives a mockup whose name a system already holds the next free suffix, and leaves that system as it was", () => {
    fs.mkdirSync(projectPath("design-systems", "shop"), { recursive: true });
    fs.writeFileSync(
      projectPath("design-systems", "shop", "vision.md"),
      "mine\n",
    );
    const taken = folderSnapshot("design-systems", "shop");
    expect(migrateDesignDrafts()).to.deep.include({
      mockup: "shop",
      system: "shop-2",
    });
    expect(specOf("shop").design).to.equal("shop-2");
    expect(folderSnapshot("design-systems", "shop")).to.deep.equal(taken);
    expect(compiledAt("design-systems", "shop-2")).to.deep.equal(
      project.shopValues,
    );
  });

  it("only removes a draft that holds no design file, naming no system and leaving the spec as it was", () => {
    createMockup("empty");
    fs.mkdirSync(projectPath("mockups", "empty", "design-draft"), {
      recursive: true,
    });
    fs.writeFileSync(
      projectPath("mockups", "empty", "design-draft", "base.json"),
      "{}\n",
    );
    const spec = projectFile("mockups", "empty", "spec.json");
    expect(
      migrateDesignDrafts().map((migrated) => migrated.mockup),
    ).to.not.include("empty");
    expect(
      fs.existsSync(projectPath("mockups", "empty", "design-draft")),
    ).to.equal(false);
    expect(projectFile("mockups", "empty", "spec.json").equals(spec)).to.equal(
      true,
    );
  });

  it("leaves a draft in place when its spec is not a JSON object, so the draft is not lost", () => {
    fs.writeFileSync(projectPath("mockups", "shop", "spec.json"), "[]\n");
    const draft = folderSnapshot("mockups", "shop", "design-draft");
    expect(
      migrateDesignDrafts().map((migrated) => migrated.mockup),
    ).to.deep.equal(["kiosk"]);
    expect(folderSnapshot("mockups", "shop", "design-draft")).to.deep.equal(
      draft,
    );
    expect(fs.existsSync(projectPath("design-systems", "shop"))).to.equal(
      false,
    );
  });

  it("leaves a draft in place when its theme file is a link, as the migration refuses to follow it out of the draft", () => {
    const theme = projectPath("mockups", "shop", "design-draft", "theme.json");
    const outside = projectPath("outside-theme.json");
    fs.renameSync(theme, outside);
    fs.symlinkSync(outside, theme);
    expect(
      migrateDesignDrafts().map((migrated) => migrated.mockup),
    ).to.deep.equal(["kiosk"]);
    expect(fs.lstatSync(theme).isSymbolicLink()).to.equal(true);
    expect(fs.existsSync(projectPath("design-systems", "shop"))).to.equal(
      false,
    );
  });

  it("leaves a draft in place when a folder of brand/ holds a link (fails on a check of the files right under brand/ alone, which deletes the link with the draft)", () => {
    const marks = projectPath(
      "mockups",
      "shop",
      "design-draft",
      "brand",
      "marks",
    );
    const outside = projectPath("outside.svg");
    fs.writeFileSync(outside, SVG_LOGO);
    fs.mkdirSync(marks, { recursive: true });
    fs.symlinkSync(outside, path.join(marks, "logo.svg"));
    expect(
      migrateDesignDrafts().map((migrated) => migrated.mockup),
    ).to.deep.equal(["kiosk"]);
    expect(
      fs.lstatSync(path.join(marks, "logo.svg")).isSymbolicLink(),
    ).to.equal(true);
  });
});
