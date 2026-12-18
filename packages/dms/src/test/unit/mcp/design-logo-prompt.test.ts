import { expect } from "chai";
import { z } from "zod";
import { MCP_TOOLS } from "../../../mcp/tools";
import { logoPrompt } from "../../helpers/locales";

const ARGUMENT = z.object({});

const GetInputSchema = z.object({
  properties: z.object({ mockup: ARGUMENT }),
});

const UpdateInputSchema = z.object({
  properties: z.object({
    mockup: ARGUMENT,
    expectedVersion: ARGUMENT,
    preset: ARGUMENT,
    vision: ARGUMENT,
    theme: z.object({
      properties: z.object({
        roles: z.object({
          anyOf: z.tuple([
            z.object({
              properties: z.object({
                primary: ARGUMENT,
                secondary: ARGUMENT,
                neutral: ARGUMENT,
              }),
            }),
            z.object({ type: z.literal("null") }),
          ]),
        }),
      }),
    }),
    uploads: z.object({
      items: z.object({
        properties: z.object({
          slot: z.object({ enum: z.array(z.string()) }),
          mode: z.object({ enum: z.array(z.string()) }),
        }),
      }),
    }),
  }),
});

function inputOf(tool: string) {
  const found = MCP_TOOLS.find((each) => each.name === tool);
  if (!found) throw new Error(`no tool ${tool}`);
  return found.inputSchema;
}

describe("[unit] the prompt of a design system from a logo", function () {
  for (const locale of ["en-GB", "fr-FR"] as const) {
    it(`names in ${locale} only design tools the MCP server serves (fails when a tool it names is renamed or removed)`, function () {
      const tools = logoPrompt(locale).match(/\bdesign_[a-z_]+/g) ?? [];
      expect(tools).to.include.members(["design_get", "design_update"]);
      expect(MCP_TOOLS.map((tool) => tool.name)).to.include.members(tools);
    });

    it(`names in ${locale} arguments design_get and design_update take (fails when one of them is renamed or dropped)`, function () {
      const prompt = logoPrompt(locale);
      for (const name of [
        "mockup",
        "expectedVersion",
        "vision",
        "theme.roles",
        "theme.components",
        "preset",
        "uploads",
      ]) {
        expect(prompt).to.contain(name);
      }
      expect(prompt).to.contain('slot "default", mode "light"');

      GetInputSchema.parse(inputOf("design_get"));
      const upload = UpdateInputSchema.parse(inputOf("design_update"))
        .properties.uploads.items.properties;
      expect(upload.slot.enum).to.include("default");
      expect(upload.mode.enum).to.include("light");
    });
  }
});
