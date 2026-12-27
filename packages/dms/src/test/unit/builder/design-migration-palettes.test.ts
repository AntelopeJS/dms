import { expect } from "chai";
import type { DesignJsonObject } from "@antelopejs/interface-dms-builder";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignJson,
} from "./helpers/design-harness";
import { compiledDesign } from "./helpers/theme-migration-oracle";
import { migrate } from "./helpers/theme-migration";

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
