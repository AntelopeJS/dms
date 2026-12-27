import { expect } from "chai";
import type { DesignJsonObject } from "@antelopejs/interface-dms-builder";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignJson,
  readLayerFile,
} from "./helpers/design-harness";
import { compiledDesign } from "./helpers/theme-migration-oracle";
import { migrate, reasonOf } from "./helpers/theme-migration";

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const BRAND_ROLE = {
  "app/app.config.ts": `export default defineDmsAppConfig({ ui: { colors: { primary: "brand" } } });\n`,
};

function palette(steps: readonly number[]): string {
  return steps.map((step) => `  --color-brand-${step}: #10b981;\n`).join("");
}

function brand500(hex: string, components: number[]): DesignJsonObject {
  const $value = { colorSpace: "srgb", components, hex };
  return { color: { brand: { "500": { $type: "color", $value } } } };
}

describe("migrating a theme layer: a value for both modes over the design's own; a migration that writes the base file alone leaves the design's token of a mode over it", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    expectOk(
      await UpdateDesign({
        action: "Set the brand",
        tokens: {
          light: brand500("#000000", [0, 0, 0]),
          dark: brand500("#ffffff", [1, 1, 1]),
        },
      }),
      "UpdateDesign",
    );
  });
  afterEach(() => destroyDesignFixture());

  it("gives both modes the :root value, which the dashboard shows today", async () => {
    await migrate(":root {\n  --color-brand-500: #10b981;\n}\n");
    const { resolved } = compiledDesign();
    expect(resolved.light["--color-brand-500"]).to.equal("#10b981");
    expect(resolved.dark["--color-brand-500"]).to.equal("#10b981");
    expect(readDesignJson("tokens/dark.tokens.json")).to.deep.equal({});
  });

  it("gives light mode the :root value beside a .dark one", async () => {
    await migrate(
      ":root {\n  --color-brand-500: #10b981;\n}\n.dark {\n  --color-brand-500: #ff0000;\n}\n",
    );
    const { resolved } = compiledDesign();
    expect(resolved.light["--color-brand-500"]).to.equal("#10b981");
    expect(resolved.dark["--color-brand-500"]).to.equal("#ff0000");
  });
});

describe("migrating a theme layer: a role on a palette of the layer; a migration that only looks for the palette's name refuses every move", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps the role when steps of its palette stay in the layer or do not exist, and moves the rest", async () => {
    const last = `  --color-brand-950: color-mix(in srgb, #10b981 40%, black);\n`;
    for (const stylesheet of [
      `@layer theme {\n  :root {\n${palette(STEPS)}  }\n}\n`,
      `:root {\n${palette(STEPS.slice(0, -1))}${last}}\n`,
      `:root {\n${palette([400, 500])}}\n`,
      `:root {\n${palette(STEPS.slice(0, -1))}}\n.dark {\n${palette([950])}}\n`,
    ]) {
      const report = await migrate(
        `${stylesheet}:root {\n  --ui-radius: 1rem;\n}\n`,
        BRAND_ROLE,
      );
      expect(reasonOf(report, "ui.colors.primary = brand")).to.include(
        "every step of the palette brand",
      );
      expect(readLayerFile("app/app.config.ts")).to.equal(
        BRAND_ROLE["app/app.config.ts"],
      );
      expect(compiledDesign().resolved.light["--ui-radius"]).to.equal("1rem");
      expectOk(
        await UpdateDesign({ action: "Start again", preset: "dms-default" }),
        "UpdateDesign",
      );
    }
  });

  it("moves the role when the steps that move complete those the design holds", async () => {
    expectOk(
      await UpdateDesign({
        action: "Set the brand",
        tokens: { base: brand500("#000000", [0, 0, 0]) },
      }),
      "UpdateDesign",
    );
    await migrate(
      `:root {\n${palette(STEPS.filter((step) => step !== 500))}}\n`,
      BRAND_ROLE,
    );
    expect(compiledDesign().uiColors.primary).to.equal("brand");
  });
});
