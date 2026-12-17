import { DESIGN_PRESETS, designPresetDirectory } from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJsonObject,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import {
  isJsonObject,
  readDesignFiles,
  readDocument,
} from "../../../implementations/dms-builder/engine/design-layout";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { offContractDesignUpdate } from "./helpers/off-contract";

const BRAND = { name: "Shop" };
const VISION = "Warm, artisanal, calm.";
const REM = { $type: "dimension", $value: { value: 0.3, unit: "rem" } };

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Start from a look", ...change };
}

function presetDocument(
  preset: (typeof DESIGN_PRESETS)[number],
): DesignDocument {
  const read = readDocument(readDesignFiles(designPresetDirectory(preset)));
  if (read.kind !== "document") throw new Error(`${preset} is not a document`);
  return read.document;
}

function withoutBrand(theme: DesignJsonObject): DesignJsonObject {
  const { brand: _brand, ...rest } = theme;
  return rest;
}

async function documentOf(): Promise<DesignDocument> {
  const design = expectOk(await GetDesign(), "GetDesign");
  if (!design.editable) throw new Error(design.reason);
  return design.document;
}

/** A system with a brand, a vision, colour modes, roles, components and tokens of its own: everything a preset must replace or keep. */
async function seedSystem(): Promise<void> {
  expectOk(
    await UpdateDesign(
      update({
        theme: {
          brand: BRAND,
          colorModes: ["light"],
          roles: { primary: "rose", secondary: "teal" },
          components: { button: { "*": { radius: "none" } } },
        },
        vision: VISION,
        tokens: {
          base: { ui: { radius: REM }, own: { token: REM } },
          light: { own: { light: REM } },
          dark: { own: { dark: REM } },
        },
      }),
    ),
    "seed the system",
  );
}

describe("a design system that starts from a preset", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    await seedSystem();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  for (const preset of DESIGN_PRESETS) {
    it(`takes the theme and tokens of ${preset} whole, and keeps the brand and the vision; an update that merges the preset over the system fails on the roles, modes, components and tokens the system had`, async () => {
      expectOk(await UpdateDesign(update({ preset })), "UpdateDesign");

      const { theme, tokens, vision } = await documentOf();
      const expected = presetDocument(preset);
      expect(theme).to.deep.equal({
        brand: BRAND,
        ...withoutBrand(expected.theme),
      });
      expect(tokens).to.deep.equal(expected.tokens);
      expect(vision).to.equal(VISION);
    });
  }

  it("makes the system the DMS default with dms-default: the theme holds the brand alone and every token file is gone; a start that only empties the tokens fails on the roles", async () => {
    expectOk(
      await UpdateDesign(update({ preset: "dms-default" })),
      "UpdateDesign",
    );

    const { theme, tokens, vision } = await documentOf();
    expect(theme).to.deep.equal({ brand: BRAND });
    expect(tokens).to.deep.equal({ base: {}, light: {}, dark: {} });
    expect(vision).to.equal(VISION);
    expect(designFileNames()).to.deep.equal(["theme.json", "vision.md"]);
  });

  it("applies the theme and tokens of the update over the preset, not under it; a start that runs after the patches loses the primary role", async () => {
    expectOk(
      await UpdateDesign(
        update({
          preset: "terminal",
          theme: { roles: { primary: "violet" } },
          tokens: { base: { own: { token: REM } } },
          vision: null,
        }),
      ),
      "UpdateDesign",
    );

    const { theme, tokens, vision } = await documentOf();
    const expected = presetDocument("terminal");
    const { roles } = expected.theme;
    const presetRoles = isJsonObject(roles) ? roles : {};
    expect(theme).to.deep.equal({
      brand: BRAND,
      ...withoutBrand(expected.theme),
      roles: { ...presetRoles, primary: "violet" },
    });
    expect(tokens.base).to.deep.equal({
      ...expected.tokens.base,
      own: { token: REM },
    });
    expect(tokens.light).to.deep.equal(expected.tokens.light);
    expect(vision).to.equal(undefined);
  });

  it("refuses a preset that is not one the DMS ships with invalid_config and writes nothing; a start that falls back to the DMS default fails on it", async () => {
    const before = await documentOf();
    for (const preset of ["brutalism", "", "Terminal", 7, null]) {
      const result = await UpdateDesign(
        offContractDesignUpdate({ action: "Start", preset }),
      );
      expect(result.ok, JSON.stringify(preset)).to.equal(false);
      expect(!result.ok && result.error.code, JSON.stringify(preset)).to.equal(
        "invalid_config",
      );
    }
    expect(await documentOf()).to.deep.equal(before);
  });
});
