import { createHash } from "node:crypto";
import path from "node:path";
import { expect } from "chai";
import {
  stageDesignLogos,
  stageLogoMigration,
  type StagedDesignLogos,
} from "../../../implementations/dms-builder/engine";
import {
  appConfig,
  createLogoProject,
  type LogoProject,
  OTHER_PNG,
  PNG_LOGO,
  stagedText,
  SVG_LOGO,
  upload,
} from "./helpers/design-logos-harness";

const UNSAFE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect onclick="alert(1)" width="8" height="8"/></svg>';

function ownedName(
  slot: string,
  mode: string,
  bytes: Buffer,
  extension = "png",
): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return `brand/${slot}-${mode}-${hash}.${extension}`;
}

function pointers(staged: StagedDesignLogos): string[] {
  return staged.issues.map((issue) => issue.pointer);
}

let project: LogoProject;

function written(staged: StagedDesignLogos): string[] {
  return staged.writes.map((write) =>
    path
      .relative(project.designDirectory, write.filePath)
      .split(path.sep)
      .join(path.posix.sep),
  );
}

function change(overrides: Partial<Parameters<typeof stageDesignLogos>[0]>) {
  return stageDesignLogos({
    designDirectory: project.designDirectory,
    current: undefined,
    logos: {},
    uploads: [],
    publicDirectory: project.publicDirectory,
    ...overrides,
  });
}

function stagesUploads(): void {
  it("names an upload after its content in brand/, and gives a light file alone no dark one", () => {
    const staged = change({
      uploads: [upload("default", "light", PNG_LOGO, "image/png")],
    });
    const light = ownedName("default", "light", PNG_LOGO);
    expect(staged.logo).to.deep.equal({ default: { light } });
    expect(written(staged)).to.deep.equal([light]);
    expect(staged.writes[0]?.bytes).to.deep.equal(PNG_LOGO);
  });

  it("refuses a dark file without a light one, and stages nothing", () => {
    const staged = change({
      uploads: [upload("default", "dark", PNG_LOGO, "image/png")],
    });
    expect(pointers(staged)).to.deep.equal(["/logos/default/light"]);
    expect(staged.writes).to.deep.equal([]);
  });

  it("stages one file for the same bytes sent for several slots, and the last of two for one slot and mode", () => {
    const staged = change({
      uploads: [
        upload("default", "light", OTHER_PNG, "image/png"),
        upload("default", "light", PNG_LOGO, "image/png"),
        upload("favicon", "light", PNG_LOGO, "image/png"),
      ],
    });
    const light = ownedName("default", "light", PNG_LOGO);
    expect(staged.logo).to.deep.equal({
      default: { light },
      favicon: { light },
    });
    expect(written(staged)).to.deep.equal([light]);
  });

  it("sanitizes an SVG and warns once for its file", () => {
    const staged = change({
      uploads: [
        upload("default", "light", UNSAFE_SVG, "image/svg+xml"),
        upload("favicon", "light", UNSAFE_SVG, "image/svg+xml"),
      ],
    });
    expect(staged.writes).to.have.length(1);
    expect(stagedText(staged.writes[0]?.bytes ?? Buffer.alloc(0))).not.to.match(
      /script|onclick/,
    );
    expect(staged.warnings.map((warning) => warning.message)).to.deep.equal([
      "The logo (default light, favicon light) held scripts, event handlers or references to other files: they were taken out of the saved SVG.",
    ]);
  });

  it("names the mode of each slot one sanitized file serves (fails on a warning that gives every slot the mode of the first)", () => {
    const staged = change({
      uploads: [
        upload("default", "light", UNSAFE_SVG, "image/svg+xml"),
        upload("default", "dark", UNSAFE_SVG, "image/svg+xml"),
      ],
    });
    expect(staged.writes).to.have.length(1);
    expect(staged.warnings.map((warning) => warning.message)).to.deep.equal([
      "The logo (default light, default dark) held scripts, event handlers or references to other files: they were taken out of the saved SVG.",
    ]);
  });

  it("refuses a file that is not what its type says, and an e-mail logo other than a PNG or a JPEG", () => {
    const staged = change({
      uploads: [
        upload("default", "light", PNG_LOGO, "image/jpeg"),
        upload("email", "light", SVG_LOGO, "image/svg+xml"),
      ],
    });
    expect(pointers(staged)).to.deep.equal(["/uploads/0", "/uploads/1"]);
  });
}

function choosesPaths(): void {
  it("keeps a file of the design directory as it is, and refuses one it lacks or a path out of it", () => {
    project.writeDesign("brand/hand.svg", SVG_LOGO);
    expect(
      change({ logos: { default: { light: "brand/hand.svg" } } }).logo,
    ).to.deep.equal({ default: { light: "brand/hand.svg" } });
    const refused = change({
      logos: {
        default: { light: "brand/missing.svg" },
        collapsed: { light: "brand/../theme.json" },
        favicon: { light: "//elsewhere.test/x.svg" },
      },
    });
    expect(pointers(refused)).to.deep.equal([
      "/logos/default/light",
      "/logos/collapsed/light",
      "/logos/favicon/light",
    ]);
  });

  it("refuses a file of brand/ that a link takes out of the design directory", () => {
    project.linkOutOfDesign("brand/linked.svg", SVG_LOGO);
    const staged = change({
      logos: { default: { light: "brand/linked.svg" } },
    });
    expect(pointers(staged)).to.deep.equal(["/logos/default/light"]);
  });

  it("refuses a file of brand/ that is not a logo format", () => {
    project.writeDesign("brand/page.html", "<html></html>");
    const staged = change({
      logos: { default: { light: "brand/page.html" } },
    });
    expect(pointers(staged)).to.deep.equal(["/logos/default/light"]);
  });

  it("refuses a file of public/ that a link takes out of it, and copies nothing", () => {
    project.linkOutOfPublic("branding/link.svg", SVG_LOGO);
    const staged = change({
      logos: { default: { light: "/branding/link.svg" } },
    });
    expect(pointers(staged)).to.deep.equal(["/logos/default/light"]);
    expect(staged.writes).to.deep.equal([]);
  });

  it("copies a file of public/ whose name starts with two dots (fails on a check that takes the name for a way out of the folder)", () => {
    project.writePublic("..logo.png", PNG_LOGO);
    const staged = change({ logos: { default: { light: "/..logo.png" } } });
    expect(staged.issues).to.deep.equal([]);
    expect(written(staged)).to.deep.equal([
      ownedName("default", "light", PNG_LOGO),
    ]);
  });

  it("copies a file of the layer's public/ into brand/", () => {
    project.writePublic("branding/logo.png", PNG_LOGO);
    const staged = change({
      logos: { email: { light: "/branding/logo.png" } },
    });
    const light = ownedName("email", "light", PNG_LOGO);
    expect(staged.logo).to.deep.equal({ email: { light } });
    expect(written(staged)).to.deep.equal([light]);
  });

  it("removes the builder's files the new logo no longer uses, never a file it did not name", () => {
    project.writeDesign("brand/hand.svg", SVG_LOGO);
    const owned = ownedName("default", "light", PNG_LOGO);
    const staged = change({
      current: { default: { light: owned, dark: "brand/hand.svg" } },
    });
    expect(staged.logo).to.equal(undefined);
    expect(staged.removals).to.deep.equal([
      path.join(project.designDirectory, owned),
    ]);
  });

  it("writes no file the design directory already holds with the same bytes", () => {
    const light = ownedName("default", "light", PNG_LOGO);
    project.writeDesign(light, PNG_LOGO);
    const staged = change({
      current: { default: { light } },
      uploads: [upload("default", "light", PNG_LOGO, "image/png")],
    });
    expect(staged.logo).to.deep.equal({ default: { light } });
    expect(staged.writes).to.deep.equal([]);
    expect(staged.removals).to.deep.equal([]);
  });
}

function migratesTheAppConfig(): void {
  const BUILDER_CONFIG = (light: string, dark: string): string =>
    `export default defineDmsAppConfig({\n  ui: { colors: { primary: "violet" } },\n  branding: {\n    logo: {\n      alt: "Helio",\n      default: { light: "${light}", dark: "${dark}" },\n    },\n    footer: { copyright: "Helio" },\n  },\n});\n`;

  it("moves the builder's branding.logo and its alt into the design, and takes it out of the app config", () => {
    project.writePublic("branding/default-light-1.png", PNG_LOGO);
    project.writePublic("branding/default-dark-1.png", OTHER_PNG);
    const config = appConfig(
      BUILDER_CONFIG(
        "/branding/default-light-1.png",
        "/branding/default-dark-1.png",
      ),
    );
    const staged = stageLogoMigration({
      appConfig: config,
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current: undefined,
    });
    const light = ownedName("default", "light", PNG_LOGO);
    const dark = ownedName("default", "dark", OTHER_PNG);
    expect(staged.logo).to.deep.equal({
      alt: "Helio",
      default: { light, dark },
    });
    expect(written(staged)).to.deep.equal([light, dark]);
    expect(config.getFullText()).not.to.contain("logo");
    expect(config.getFullText()).to.contain('footer: { copyright: "Helio" }');
    expect(staged.warnings.map((warning) => warning.code)).to.deep.equal([
      "logo_left_in_public",
      "logo_left_in_public",
    ]);
  });

  it("keeps the design's slots the app config does not set, and lets the app config's win where both set one", () => {
    project.writeDesign("brand/design.svg", SVG_LOGO);
    project.writeDesign("brand/icon.svg", SVG_LOGO);
    project.writePublic("branding/logo.png", PNG_LOGO);
    const staged = stageLogoMigration({
      appConfig: appConfig(
        `export default defineDmsAppConfig({ branding: { logo: { default: { light: "/branding/logo.png" } } } });\n`,
      ),
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current: {
        alt: "Design",
        default: { light: "brand/design.svg" },
        collapsed: { light: "brand/icon.svg" },
      },
    });
    expect(staged.logo).to.deep.equal({
      alt: "Design",
      default: { light: ownedName("default", "light", PNG_LOGO) },
      collapsed: { light: "brand/icon.svg" },
    });
    expect(staged.removals).to.deep.equal([]);
  });

  it("replaces the design's slot whole where the app config sets it, so its dark file follows the light one", () => {
    project.writeDesign("brand/a.svg", SVG_LOGO);
    project.writeDesign("brand/b.svg", SVG_LOGO);
    project.writePublic("branding/legacy.png", PNG_LOGO);
    const staged = stageLogoMigration({
      appConfig: appConfig(
        `export default defineDmsAppConfig({ branding: { logo: { default: { light: "/branding/legacy.png" } } } });\n`,
      ),
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current: { default: { light: "brand/a.svg", dark: "brand/b.svg" } },
    });
    expect(staged.logo).to.deep.equal({
      default: { light: ownedName("default", "light", PNG_LOGO) },
    });
  });

  it("drops branding from an app config it leaves empty", () => {
    project.writePublic("branding/logo.png", PNG_LOGO);
    const config = appConfig(
      `export default defineDmsAppConfig({\n  branding: { logo: { default: { light: "/branding/logo.png" } } },\n});\n`,
    );
    stageLogoMigration({
      appConfig: config,
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current: undefined,
    });
    expect(config.getFullText()).to.equal(
      "export default defineDmsAppConfig({});\n",
    );
  });
}

function leavesWhatCodeSets(): void {
  it("migrates beside a property the app config sets in code, and leaves one that a spread may hide", () => {
    project.writePublic("branding/logo.png", PNG_LOGO);
    const logo = `branding: { logo: { default: { light: "/branding/logo.png" } } }`;
    const migrate = (source: string) =>
      stageLogoMigration({
        appConfig: appConfig(source),
        publicDirectory: project.publicDirectory,
        designDirectory: project.designDirectory,
        current: undefined,
      });
    expect(
      migrate(
        `const ui = { colors: { primary: "violet" } };\nexport default defineDmsAppConfig({ ui, ${logo} });\n`,
      ).logo,
    ).to.deep.equal({
      default: { light: ownedName("default", "light", PNG_LOGO) },
    });
    const hidden = migrate(
      `const base = {};\nexport default defineDmsAppConfig({ ...base, ${logo} });\n`,
    );
    expect(hidden.logo).to.equal(undefined);
    expect(hidden.warnings.map((warning) => warning.code)).to.deep.equal([
      "logo_set_in_code",
    ]);
  });

  it("leaves an app config that sets branding.logo in code, and says so", () => {
    const source = `const LOGO = "/branding/logo.svg";\nexport default defineDmsAppConfig({ branding: { logo: { default: { light: LOGO } } } });\n`;
    const config = appConfig(source);
    const current = { default: { light: "brand/design.svg" } };
    const staged = stageLogoMigration({
      appConfig: config,
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current,
    });
    expect(staged.logo).to.deep.equal(current);
    expect(staged.writes).to.deep.equal([]);
    expect(staged.warnings.map((warning) => warning.code)).to.deep.equal([
      "logo_set_in_code",
    ]);
    expect(config.getFullText()).to.equal(source);
  });

  it("changes nothing in an app config without branding.logo", () => {
    const source = `export default defineDmsAppConfig({ ui: { colors: { primary: "violet" } } });\n`;
    const config = appConfig(source);
    const staged = stageLogoMigration({
      appConfig: config,
      publicDirectory: project.publicDirectory,
      designDirectory: project.designDirectory,
      current: undefined,
    });
    expect(staged).to.deep.equal({
      logo: undefined,
      writes: [],
      removals: [],
      warnings: [],
      issues: [],
    });
    expect(config.getFullText()).to.equal(source);
  });
}

describe("design logos", () => {
  beforeEach(() => {
    project = createLogoProject();
  });

  afterEach(() => {
    project.remove();
  });

  stagesUploads();
  choosesPaths();
  migratesTheAppConfig();
  leavesWhatCodeSets();
});
