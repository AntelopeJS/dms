import {
  COMPONENT_ATOMS,
  DESIGN_PRESETS,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";
import { expect } from "chai";
import { z } from "zod";
import { PRESET_LOOKS } from "../../../implementations/dms-builder/engine/design-choices";
import { MCP_TOOLS } from "../../../mcp/tools";
import { renderDesignContext } from "../../../utils/design-context";

function codes(values: readonly string[]): string {
  return values.map((value) => `\`${value}\``).join(", ");
}

const context = renderDesignContext({
  compiled: undefined,
  namedCompositions: new Map(),
});

const updateTool = MCP_TOOLS.find(({ name }) => name === "design_update");

const inputSchema = z.object({
  properties: z.object({
    preset: z.object({ enum: z.array(z.string()), description: z.string() }),
    theme: z.object({
      properties: z.object({
        components: z.object({ description: z.string() }),
      }),
    }),
  }),
});

function updateSchema() {
  if (updateTool === undefined) throw new Error("design_update is missing");
  return inputSchema.parse(updateTool.inputSchema).properties;
}

describe("[unit] what the design context and design_update tell an agent of the atoms and the presets", function () {
  it("names every atom of the registry, each of its settings, every value of a named choice and every step in the design context; a hand-written list misses the next atom the registry gains", () => {
    for (const [name, atom] of COMPONENT_ATOMS) {
      expect(context, name).to.include(`- \`${name}\` takes`);
      for (const key of atom.keys) {
        expect(context, `${name}.${key}`).to.include(`\`${key}\``);
      }
    }
    for (const [key, values] of Object.entries(SETTING_CHOICES)) {
      expect(context, key).to.include(`\`${key}\` (${codes(values)})`);
    }
    for (const [key, values] of Object.entries(SETTING_STEPS)) {
      expect(context, key).to.include(`\`${key}\` ${codes(values)}`);
    }
  });

  it("names every preset with its look and the preset field in the design context, so a preset the DMS gains needs no edit here", () => {
    expect(context).to.include("`preset` of design_update");
    expect(context).to.include("| `dms-default` |");
    for (const preset of DESIGN_PRESETS) {
      expect(context, preset).to.include(
        `| \`${preset}\` | ${PRESET_LOOKS[preset]} |`,
      );
    }
  });

  it("types preset in design_update as the DMS default and each preset, with each look, and names every atom on theme.components", () => {
    const { preset, theme } = updateSchema();

    expect(preset.enum).to.deep.equal(["dms-default", ...DESIGN_PRESETS]);
    for (const [name, look] of Object.entries(PRESET_LOOKS)) {
      expect(preset.description, name).to.include(`\`${name}\`: ${look}`);
      expect(updateTool?.description, name).to.include(`\`${name}\`: ${look}.`);
    }
    for (const name of COMPONENT_ATOMS.keys()) {
      expect(theme.properties.components.description, name).to.include(
        `\`${name}\` takes`,
      );
    }
    for (const [key, values] of Object.entries(SETTING_CHOICES)) {
      expect(theme.properties.components.description, key).to.include(
        `\`${key}\` (${codes(values)})`,
      );
    }
  });
});
