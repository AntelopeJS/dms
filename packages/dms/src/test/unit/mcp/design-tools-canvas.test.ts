import type { JsonValue } from "@antelopejs/interface-dms/json";
import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";

const ToolAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

const UpdatedAnswerSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    changed: z.object({
      light: z.record(z.string(), z.string().nullable()),
      dark: z.record(z.string(), z.string().nullable()),
    }),
  }),
});

async function callTool(
  name: string,
  args: JsonValue,
): Promise<{ text: string; isError: boolean }> {
  const reply = await answerMcpMessage(
    { access: "safe", tools: MCP_TOOLS },
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    "design-tools-canvas",
  );
  const { content, isError } = ToolAnswerSchema.parse(reply).result;
  return { text: content[0]?.text ?? "", isError: isError === true };
}

const gradientToken = (stops: JsonValue): JsonValue => ({
  base: {
    dms: { canvas: { "gradient-1": { $type: "gradient", $value: stops } } },
  },
});

const VIOLET_TO_CLEAR: JsonValue = [
  {
    color: { colorSpace: "srgb", components: [0.486, 0.227, 0.929] },
    position: 0,
  },
  {
    color: { colorSpace: "srgb", components: [1, 1, 1], alpha: 0 },
    position: 1,
  },
];

describe("[unit] the design tools on the canvas backdrop", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("design_update writes the backdrop and a gradient token that pins its stops, and the compiled layer follows both (fails when a gradient token is refused, or the backdrop is stored but compiles to nothing)", async () => {
    const written = await callTool("design_update", {
      action: "Wash the canvas in violet",
      theme: { components: { canvas: { "*": { backdrop: "wash" } } } },
      tokens: gradientToken(VIOLET_TO_CLEAR),
    });
    expect(written.isError, written.text).to.equal(false);
    const { changed } = UpdatedAnswerSchema.parse(
      JSON.parse(written.text),
    ).data;
    for (const scheme of [changed.light, changed.dark]) {
      expect(scheme["--dms-canvas-layer"]).to.equal(
        "linear-gradient(to bottom, #7c3aed 0%, rgba(255, 255, 255, 0) 100%)",
      );
      expect(scheme["--dms-canvas-gradient-1"]).to.equal(
        "#7c3aed 0%, rgba(255, 255, 255, 0) 100%",
      );
    }
    expect(designFileNames()).to.deep.equal(["theme.json", "tokens"]);
  });

  it("design_update refuses a backdrop the canvas does not list, a scope other than *, and a gradient with one stop or CSS text, and writes nothing (fails when any is stored unchecked)", async () => {
    const refusals: Record<string, JsonValue>[] = [
      { theme: { components: { canvas: { "*": { backdrop: "sunset" } } } } },
      { theme: { components: { canvas: { primary: { backdrop: "none" } } } } },
      { tokens: gradientToken([VIOLET_TO_CLEAR[0] ?? null]) },
      { tokens: gradientToken("linear-gradient(red, blue)") },
    ];
    for (const patch of refusals) {
      const refused = await callTool("design_update", {
        action: "Restyle the canvas",
        ...patch,
      });
      expect(refused.isError, JSON.stringify(patch)).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});
