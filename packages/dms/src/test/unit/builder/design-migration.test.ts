import fs from "node:fs";
import type {
  DesignUpdated,
  ThemeLayerMigration,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  layerPath,
  OP_TIMEOUT,
  readDesignJson,
  readLayerFile,
  registerProjectLayer,
} from "./helpers/design-harness";
import {
  CLIENT_A_STYLESHEET,
  CONSOLE_STYLESHEET,
  THEME_LAYERS,
  type ThemeLayerFixture,
} from "./helpers/theme-layers";
import {
  compiledDeclaration,
  compiledDesign,
  computed,
  declaredValue,
  sameValues,
  writeLayer,
} from "./helpers/theme-migration-oracle";

const MIGRATE = {
  action: "Move the theme layer into design/",
  migrateThemeLayer: true,
} as const;

const ASSISTANT_VARIABLES = [
  "--dms-assistant-halo",
  "--dms-assistant-tint",
  "--dms-assistant-line",
];

const MODE_SELECTORS: ReadonlyArray<{
  source: ":root" | ":root.dark";
  compiled: ":root" | ".dark";
}> = [
  { source: ":root", compiled: ":root" },
  { source: ":root.dark", compiled: ".dark" },
];

interface Migrated {
  pending: ThemeLayerMigration | undefined;
  updated: DesignUpdated;
}

function fixture(name: string): ThemeLayerFixture {
  const found = THEME_LAYERS.find((layer) => layer.name === name);
  if (found === undefined) throw new Error(`no fixture ${name}`);
  return found;
}

async function migrated(layer: ThemeLayerFixture): Promise<Migrated> {
  if (layer.files !== undefined) {
    writeLayer(layer.files);
    await registerProjectLayer();
  }
  const pending = expectOk(await GetDesign(), "GetDesign").themeLayer;
  const updated = expectOk(await UpdateDesign(MIGRATE), "UpdateDesign");
  return { pending, updated };
}

function reportOf(result: Migrated): ThemeLayerMigration {
  const report = result.updated.themeLayer;
  if (report === undefined) throw new Error("the update reports no migration");
  return report;
}

function whats(entries: readonly { what: string }[]): string[] {
  return entries.map((entry) => entry.what).sort();
}

describe("migrating the console's theme layer to design/ (V9 replayed)", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("moves the console's palette, roles and logos, 11 of 11 palette values identical, and drops its assistant formulas, which read the secondary the DMS default already gives the assistant, since the default holds an assistant formula V9 lacked (fails when a layer covering some assistant formulas pins the role)", async () => {
    const result = await migrated(fixture("console"));
    const report = reportOf(result);
    expect(result.pending?.moved).to.deep.equal(report.moved);
    const values = sameValues(report, CONSOLE_STYLESHEET);
    expect(values.differences).to.deep.equal([]);
    expect(values).to.include({ checked: 11, same: 11 });
    const moved = (prefix: string) =>
      report.moved.filter(({ to }) => to.startsWith(prefix));
    expect(
      moved("dropped: the DMS formula reads secondary for assistant already"),
    ).to.have.length(6);
    expect(moved("theme.json inputRoles.")).to.deep.equal([]);
    expect(moved("theme.json roles.")).to.have.length(3);
    expect(moved("theme.json brand.logo.")).to.have.length(5);
    expect(whats(report.kept)).to.deep.equal([
      "@layer theme, base, dms, components, utilities",
      "@layer utilities",
      "icon file",
      "icon file",
      "icon file",
      "icon file",
      "logo file",
      "logo file",
      "logo file",
      "ui.icons",
    ]);
    for (const { reason } of report.kept) expect(reason).to.not.equal("");
    const theme = readDesignJson("theme.json");
    expect(theme).to.deep.include({
      roles: { primary: "cloud", secondary: "dms", neutral: "neutral" },
    });
    expect(theme).to.not.have.property("inputRoles");
    expect(theme).to.have.nested.property("brand.logo.alt", "Console");
  });

  it("reports every value the moved palette and roles change, as design/ compiles it and, for a role colour design/ leaves out, as Nuxt UI derives it", async () => {
    const { changed } = (await migrated(fixture("console"))).updated;
    const compiled = compiledDesign();
    for (const [mode, step] of [
      ["light", 500],
      ["dark", 400],
    ] as const) {
      for (const shade of [
        50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
      ]) {
        expect(changed[mode]).to.have.property(`--color-cloud-${shade}`);
      }
      expect(changed[mode]).to.include.keys("--ui-primary", "--ui-assistant");
      const compiledAs = (variable: string) =>
        variable === "--ui-assistant" || variable === "--ui-secondary"
          ? `--ui-color-secondary-${step}`
          : variable.replace("--ui-color-assistant-", "--ui-color-secondary-");
      for (const [variable, value] of Object.entries(changed[mode])) {
        expect(value, variable).to.equal(
          compiled.resolved[mode][variable] ??
            compiled.resolved[mode][compiledAs(variable)],
        );
      }
    }
  });

  it("leaves the console's layer with what the design does not hold", async () => {
    await migrated(fixture("console"));
    const stylesheet = readLayerFile("app/assets/css/console.css");
    for (const moved of [
      "--color-cloud-",
      "--dms-assistant-",
      "accent palette",
    ]) {
      expect(stylesheet).to.not.include(moved);
    }
    for (const kept of [
      "@layer theme, base, dms, components, utilities;",
      ".console-accent",
    ]) {
      expect(stylesheet).to.include(kept);
    }
    const appConfig = readLayerFile("app/app.config.ts");
    for (const moved of ["branding", "colors"]) {
      expect(appConfig).to.not.include(moved);
    }
    expect(appConfig).to.include("icons: {}");
  });

  it("compiles the console's assistant formulas from the input role it now points", async () => {
    await migrated(fixture("console"));
    const css = CONSOLE_STYLESHEET;
    const { css: compiledCss, inputRoles } = compiledDesign();
    expect(inputRoles).to.deep.include({ assistant: "secondary" });
    for (const variable of ASSISTANT_VARIABLES) {
      for (const selectors of MODE_SELECTORS) {
        expect(
          computed(
            compiledDeclaration(compiledCss, selectors.compiled, variable),
            "formula",
          ),
          `${variable} under ${selectors.compiled}`,
        ).to.equal(
          computed(declaredValue(css, selectors.source, variable), "formula"),
        );
      }
    }
  });
});

describe("migrating the other theme layers of V9 to design/", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("moves a client's fonts, shadows, palette and pinned primary, 17 of 17 values identical", async () => {
    const report = reportOf(await migrated(fixture("client-a")));
    const values = sameValues(report, CLIENT_A_STYLESHEET);
    expect(values.differences).to.deep.equal([]);
    expect(values).to.include({ checked: 17, same: 17 });
    const kept = whats(report.kept);
    const rules = kept.filter(
      (what) =>
        !["icon file", "logo file"].includes(what) && !what.startsWith("ui."),
    );
    expect(rules).to.have.length(13);
    expect(kept).to.include.members([
      "ui.colors.tertiary = fuchsia",
      "ui.colors.quaternary = indigo",
      "ui.badge",
      "ui.avatar",
      "ui.calendar",
    ]);
    expect(
      report.kept.find(({ what }) => what === "ui.colors.tertiary = fuchsia")
        ?.reason,
    ).to.include("seven roles");
  });

  it("moves a client's Tailwind roles and PNG logos, and deletes the app config they leave empty", async () => {
    const report = reportOf(await migrated(fixture("client-b")));
    expect(whats(report.moved)).to.deep.equal([
      "branding.logo.default.dark = /img/brand/logo-dark.png",
      "branding.logo.default.light = /img/brand/logo-light.png",
      "ui.colors.info = sky",
      "ui.colors.primary = blue",
    ]);
    expect(fs.existsSync(layerPath("app/app.config.ts"))).to.equal(false);
  });

  it("keeps a logo on another host in the app config, with the reason", async () => {
    const result = await migrated(fixture("mailing-playground"));
    expect(result.pending).to.equal(undefined);
    const report = reportOf(result);
    expect(report.moved).to.deep.equal([]);
    expect(whats(report.kept)).to.deep.equal(["branding.logo.email.light"]);
    expect(report.kept[0]?.reason).to.include("stays in the app config");
    expect(readLayerFile("app/app.config.ts")).to.include(
      "https://www.example.com/playground/email-logo.png",
    );
  });

  for (const name of ["scenario-app", "template", "client-c"]) {
    it(`finds nothing to move in ${name}`, async () => {
      const result = await migrated(fixture(name));
      expect(result.pending).to.equal(undefined);
      expect(result.updated.themeLayer?.moved ?? []).to.deep.equal([]);
      expect(result.updated.themeLayer?.kept ?? []).to.deep.equal([]);
    });
  }
});

describe("replaying a theme layer migration", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  for (const layer of THEME_LAYERS) {
    it(`changes no file the second time in ${layer.name}`, async () => {
      await migrated(layer);
      const second = await UpdateDesign(MIGRATE);
      expect(
        expectOk(second, "second UpdateDesign").themeLayer?.moved ?? [],
      ).to.deep.equal([]);
      expect(second.ok && second.changes).to.deep.equal([]);
      expect(expectOk(await GetDesign(), "GetDesign").themeLayer).to.equal(
        undefined,
      );
    });
  }
});
