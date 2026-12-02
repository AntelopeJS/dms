import fs from "node:fs";
import type { OpResult } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { GetTheme, SetTheme } from "../../../implementations/dms-builder";
import { destroyFixture, expectOk } from "./harness";
import { fileBytes } from "./helpers/file-text";
import {
  brandingFiles,
  configDraft,
  createThemeFixture,
  designBrandFiles,
  designPath,
  layerPath,
  OP_TIMEOUT,
  PNG_LOGO,
  readDesignTheme,
  readLayerFile,
  seedLegacyLogo,
  SVG_LOGO,
  upload,
  writeDesignFile,
  writeLayerFile,
} from "./helpers/theme-harness";

const DARK_PNG = Buffer.concat([PNG_LOGO, Buffer.from([1])]);

function pointers(result: OpResult<unknown>): string[] {
  return !result.ok && result.error.code === "invalid_config"
    ? result.error.issues.map((issue) => issue.pointer)
    : [];
}

function detail(result: OpResult<unknown>): string {
  return !result.ok && result.error.code === "unsupported"
    ? result.error.detail
    : "";
}

function legacyConfig(logos: string): string {
  return `export default defineDmsAppConfig({\n  ui: { colors: { primary: "violet" } },\n  branding: { logo: ${logos} },\n});\n`;
}

function writesTheDesignDirectory(): void {
  it("writes a light logo alone, with no dark file, so the dashboard draws the light one in dark mode", async () => {
    expectOk(
      await SetTheme(
        configDraft({
          uploads: [upload("default", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "SetTheme",
    );
    const { logos } = expectOk(await GetTheme(), "GetTheme");
    const light = logos.default?.light ?? "";
    expect(logos).to.deep.equal({ default: { light } });
    expect(readDesignTheme()).to.deep.equal({
      brand: { logo: { default: { light } } },
    });
  });

  it("refuses a dark logo without a light one, and writes nothing", async () => {
    const result = await SetTheme(
      configDraft({
        uploads: [upload("default", "dark", PNG_LOGO, "image/png")],
      }),
    );
    expect(pointers(result)).to.deep.equal(["/logos/default/light"]);
    expect(designBrandFiles()).to.deep.equal([]);
    expect(fs.existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("keeps the rest of theme.json and the logo's alt", async () => {
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ brand: { name: "Helio", logo: { alt: "Helio" } }, roles: { primary: "violet" } }, null, 2)}\n`,
    );
    expectOk(
      await SetTheme(
        configDraft({
          uploads: [upload("default", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "SetTheme",
    );
    const light = expectOk(await GetTheme(), "GetTheme").logos.default?.light;
    expect(readDesignTheme()).to.deep.equal({
      brand: { name: "Helio", logo: { alt: "Helio", default: { light } } },
      roles: { primary: "violet" },
    });
  });

  it("points a slot at a file of the design directory as it is, and never deletes it", async () => {
    writeDesignFile("brand/hand.svg", SVG_LOGO);
    expectOk(
      await SetTheme(
        configDraft({ logos: { default: { light: "brand/hand.svg" } } }),
      ),
      "SetTheme",
    );
    expect(readDesignTheme()).to.deep.equal({
      brand: { logo: { default: { light: "brand/hand.svg" } } },
    });
    expectOk(await SetTheme(configDraft()), "SetTheme");
    expect(designBrandFiles()).to.deep.equal(["hand.svg"]);
  });

  it("refuses a path the design directory does not hold", async () => {
    const result = await SetTheme(
      configDraft({ logos: { default: { light: "brand/missing.svg" } } }),
    );
    expect(pointers(result)).to.deep.equal(["/logos/default/light"]);
  });

  it("refuses to read or save into a design directory the dashboard cannot read", async () => {
    writeDesignFile("theme.json", '{ "roles": { "primary": 3 } }\n');
    expect(detail(await GetTheme())).to.contain("design/theme.json");
    const result = await SetTheme(
      configDraft({
        uploads: [upload("default", "light", PNG_LOGO, "image/png")],
      }),
    );
    expect(detail(result)).to.contain("roles.primary");
    expect(designBrandFiles()).to.deep.equal([]);
  });

  it("answers stale when theme.json changed since the theme was read", async () => {
    const theme = expectOk(await GetTheme(), "GetTheme");
    writeDesignFile("theme.json", '{ "roles": { "primary": "rose" } }\n');
    const result = await SetTheme(configDraft(), {
      expectedVersion: theme.version,
    });
    expect(!result.ok && result.error.code).to.equal("stale");
  });
}

function migratesTheAppConfigLogos(): void {
  it("reads back the logos an earlier builder wrote into the app config, and moves the ones a save keeps into the design directory", async () => {
    const light = seedLegacyLogo("default", "light", PNG_LOGO);
    const dark = seedLegacyLogo("default", "dark", DARK_PNG);
    writeLayerFile(
      "app/app.config.ts",
      legacyConfig(`{ default: { light: "${light}", dark: "${dark}" } }`),
    );
    const before = expectOk(await GetTheme(), "GetTheme");
    expect(before.logos).to.deep.equal({ default: { light, dark } });
    expectOk(
      await SetTheme(configDraft({ logos: before.logos }), {
        expectedVersion: before.version,
      }),
      "SetTheme",
    );
    const after = expectOk(await GetTheme(), "GetTheme").logos.default;
    expect(after?.light).to.equal(light.replace("/branding/", "brand/"));
    expect(after?.dark).to.equal(dark.replace("/branding/", "brand/"));
    expect(fileBytes(designPath(after?.light ?? ""))).to.deep.equal(PNG_LOGO);
    expect(fileBytes(designPath(after?.dark ?? ""))).to.deep.equal(DARK_PNG);
    expect(readLayerFile("app/app.config.ts")).not.to.contain("branding");
    expect(brandingFiles()).to.deep.equal([]);
  });

  it("drops the logos of the app config on a save that leaves them out, and creates no theme.json", async () => {
    const light = seedLegacyLogo();
    writeLayerFile(
      "app/app.config.ts",
      legacyConfig(`{ default: { light: "${light}" } }`),
    );
    expectOk(await SetTheme(configDraft()), "SetTheme");
    expect(readLayerFile("app/app.config.ts")).not.to.contain("branding");
    expect(brandingFiles()).to.deep.equal([]);
    expect(fs.existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("copies a file put in public/ by hand, and leaves it there", async () => {
    writeLayerFile("public/brand/acme.svg", SVG_LOGO);
    writeLayerFile(
      "app/app.config.ts",
      legacyConfig(`{ default: { light: "/brand/acme.svg" } }`),
    );
    const before = expectOk(await GetTheme(), "GetTheme");
    expectOk(await SetTheme(configDraft({ logos: before.logos })), "SetTheme");
    const light = expectOk(await GetTheme(), "GetTheme").logos.default?.light;
    expect(light).to.match(/^brand\/default-light-[0-9a-f]{8}\.svg$/);
    expect(fs.existsSync(layerPath("public/brand/acme.svg"))).to.equal(true);
  });

  it("shows the app config's logo over the design's, as the dashboard does", async () => {
    writeDesignFile("brand/design.svg", SVG_LOGO);
    writeDesignFile(
      "theme.json",
      '{ "brand": { "logo": { "default": { "light": "brand/design.svg" } } } }\n',
    );
    const light = seedLegacyLogo();
    writeLayerFile(
      "app/app.config.ts",
      legacyConfig(`{ default: { light: "${light}" } }`),
    );
    expect(expectOk(await GetTheme(), "GetTheme").logos).to.deep.equal({
      default: { light },
    });
  });

  it("refuses a logo for a slot and mode the app config sets in code, and writes nothing", async () => {
    writeLayerFile(
      "app/app.config.ts",
      `const LOGO = "/branding/logo.svg";\n${legacyConfig("{ default: { light: LOGO } }")}`,
    );
    const result = await SetTheme(
      configDraft({
        uploads: [upload("default", "light", PNG_LOGO, "image/png")],
      }),
    );
    expect(detail(result)).to.contain("branding.logo.default.light");
    expect(designBrandFiles()).to.deep.equal([]);
  });

  it("saves the other slots of an app config that sets one in code, and keeps that code", async () => {
    writeLayerFile(
      "app/app.config.ts",
      `const LOGO = "/branding/logo.svg";\n${legacyConfig("{ default: { light: LOGO } }")}`,
    );
    expectOk(
      await SetTheme(
        configDraft({
          uploads: [upload("collapsed", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "SetTheme",
    );
    expect(readLayerFile("app/app.config.ts")).to.contain(
      "default: { light: LOGO }",
    );
    expect(designBrandFiles()).to.have.length(1);
  });
}

describe("theme logos in the design directory", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createThemeFixture();
  });

  afterEach(() => {
    destroyFixture();
  });

  writesTheDesignDirectory();
  migratesTheAppConfigLogos();
});
