import { expect } from "chai";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readLayerFile,
} from "./helpers/design-harness";
import { migrate, reasonOf, STYLESHEET } from "./helpers/theme-migration";

const RADIUS = "  --ui-radius: 1rem;\n";

async function expectLeft(declaration: string, reason: string): Promise<void> {
  const [name = ""] = declaration.split(":");
  const report = await migrate(`:root {\n${RADIUS}  ${declaration};\n}\n`);
  expect(
    report.moved.map(({ what }) => what),
    declaration,
  ).to.deep.equal([":root { --ui-radius }"]);
  expect(
    reasonOf(report, `:root { ${name.replaceAll("\\", "")} }`),
    declaration,
  ).to.include(reason);
  expect(readLayerFile(STYLESHEET), declaration).to.equal(
    `:root {\n  ${declaration};\n}\n`,
  );
}

describe("migrating a theme layer: a name no token can have; a migration that splits any name at its dash renames the variable or refuses every move", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps a variable whose name has an escaped dot, a letter outside ASCII or nothing after its dash, and moves the others", async () => {
    for (const declaration of [
      "--spacing-0\\.5: 2px",
      "--größe: 2px",
      "--panel-: 2px",
    ]) {
      await expectLeft(declaration, "no token can have its name");
    }
  });
});

describe("migrating a theme layer: a variable the design cannot hold; a migration that finds out at the compile refuses every move", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps a variable named as a group of DMS tokens, and moves the others", async () => {
    for (const declaration of [
      "--color: #ff0000",
      "--text: #333333",
      "--shadow: 0 1px 2px #000000",
      "--ui: 4px",
      "--dms: 3px",
    ]) {
      await expectLeft(declaration, "token path is taken");
    }
  });

  it("keeps a variable named as a group of the design's own tokens, or as a name under one of its tokens", async () => {
    const size = { $type: "dimension", $value: { value: 1, unit: "px" } };
    expectOk(
      await UpdateDesign({
        action: "Add tokens",
        tokens: { base: { accent: { soft: size }, panel: size } },
      }),
      "UpdateDesign",
    );
    await expectLeft("--accent: #10b981", "token path is taken");
    await expectLeft("--panel-gap: 2px", "token path is taken");
  });

  it("keeps a variable whose path runs through one moved in the other mode", async () => {
    const report = await migrate(
      ":root {\n  --brand: #000000;\n}\n.dark {\n  --brand-500: #ffffff;\n}\n",
    );
    expect(report.moved.map(({ what }) => what)).to.deep.equal([
      ":root { --brand }",
    ]);
    expect(reasonOf(report, ".dark { --brand-500 }")).to.include(
      "token path is taken",
    );
  });

  it("keeps a color whose components leave the range a token holds, which CSS clamps", async () => {
    for (const color of [
      "hsl(210 140% 98%)",
      "oklch(1.2 0.1 20)",
      "oklab(-0.1 0.1 0.1)",
      "hsl(210 40% 98% / 150%)",
    ]) {
      await expectLeft(`--panel: ${color}`, "no value of a token type");
    }
  });
});
