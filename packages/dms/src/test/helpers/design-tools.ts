import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { answerMcpMessage } from "../../mcp/protocol";
import { MCP_TOOLS } from "../../mcp/tools";

const ToolAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

const ValuesSchema = z.record(z.string(), z.string());

export const DesignAnswerSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    system: z.object({ name: z.string(), platform: z.boolean() }),
    exists: z.boolean(),
    compiled: z.object({
      colors: z.record(z.string(), z.string()),
      colorModes: z.array(z.string()),
      values: z.object({ light: ValuesSchema, dark: ValuesSchema }),
      increasedContrast: z.object({ light: ValuesSchema, dark: ValuesSchema }),
    }),
    document: z
      .object({
        theme: z.object({ colorModes: z.array(z.string()).optional() }),
      })
      .optional(),
    version: z.string(),
  }),
});

export async function callTool(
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
    "design-tools",
  );
  const { content, isError } = ToolAnswerSchema.parse(reply).result;
  return { text: content[0]?.text ?? "", isError: isError === true };
}
