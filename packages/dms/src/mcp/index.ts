import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { getConfig, type McpConfig } from "../config";
import { McpAccessSchema } from "./access";
import type { McpSettings } from "./server";

const McpConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    access: McpAccessSchema.optional(),
    mcpJson: z.boolean().optional(),
    codexConfig: z.boolean().optional(),
    backendUrl: z.string().optional(),
  })
  .strict()
  .optional() satisfies z.ZodType<McpConfig | undefined>;

function settingsOf(dev: boolean): McpSettings | undefined {
  const parsed = McpConfigSchema.safeParse(getConfig().mcp);
  if (!parsed.success) {
    Logging.Error(
      `[DMS] The mcp config is invalid, so the MCP server is off: ${parsed.error.message}`,
    );
    return undefined;
  }
  const config = parsed.data ?? {};
  if (!(config.enabled ?? dev)) return undefined;
  return {
    access: config.access ?? "full",
    writeMcpJson: config.mcpJson ?? true,
    writeCodexConfig: config.codexConfig ?? true,
    backendUrl: config.backendUrl,
  };
}

/**
 * Registers `/dms/mcp`, which serves member tokens wherever the DMS runs, and
 * serves the builder MCP to the local process when it is enabled.
 */
export async function startMcp(dev: boolean): Promise<void> {
  await import("./route");
  const settings = settingsOf(dev);
  if (settings === undefined) return;
  const { serveMcp } = await import("./server");
  await serveMcp(settings);
}
