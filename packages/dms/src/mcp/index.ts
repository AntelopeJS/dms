import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { getConfig, type McpConfig, memberMcpServed } from "../config";
import { McpAccessSchema } from "./access";
import type { McpSettings } from "./server";

const McpConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    access: McpAccessSchema.optional(),
    mcpJson: z.boolean().optional(),
    codexConfig: z.boolean().optional(),
    backendUrl: z.string().optional(),
    publicUrl: z.url({ protocol: /^https?$/ }).optional(),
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

let stopServingLocalSession: (() => void) | undefined;

/**
 * Registers `/dms/mcp`, which serves member tokens while the Read capability
 * is on, the OAuth endpoints agents connect to it through and My AI agents
 * with them, and serves the builder MCP to the local process when it is
 * enabled.
 */
export async function startMcp(dev: boolean): Promise<void> {
  const { registerAiPermissions } = await import("./actions/availability");
  registerAiPermissions();
  const route = await import("./route");
  if (memberMcpServed()) {
    await import("./oauth/routes");
    await import("./agents");
  }
  stopServingLocalSession = route.stopServingMcpSession;
  const settings = settingsOf(dev);
  if (settings === undefined) return;
  const { serveMcp } = await import("./server");
  await serveMcp(settings);
}

/**
 * Stops serving the local process's MCP session, if {@link startMcp} ran:
 * member tokens keep being served.
 */
export function stopMcp(): void {
  stopServingLocalSession?.();
}

let stopDrawing: (() => Promise<void>) | undefined;

/**
 * Serves the export job routes (`/api/mockup/:name/export`) beside the
 * mockup engine's routes, for the viewer's customer file. With `draws`,
 * also draws the pages of every mockup ahead, in the background, as
 * `startVersionDrawing` says, a change on disk included, so an export finds
 * their pictures ready. With `staging`, the pictures and a view of each
 * version go in each mockup's committed `history/`, for the staging to
 * show; without it, in the project's `.antelope/mockup-pictures/`.
 */
export async function startMockupExport(
  mockupsDir: string,
  {
    draws = false,
    staging = false,
  }: { draws?: boolean; staging?: boolean } = {},
): Promise<void> {
  const { registerMockupExportRoute } = await import("./mockup-export/route");
  const { pictureStore } = await import("./mockup-export/pictures");
  const store = pictureStore(mockupsDir, staging);
  let giveWay = (): Promise<() => void> => Promise.resolve(() => undefined);
  registerMockupExportRoute(mockupsDir, { store, giveWay: () => giveWay() });
  if (!draws || stopDrawing) return;
  const { startVersionDrawing } = await import("./mockup-export/views");
  const { dashboardOrigin } = await import("./tools/page-verify");
  const { watchEveryMockup } = await import("../mockup");
  const stopWatching = await watchEveryMockup();
  const drawing = startVersionDrawing(store, dashboardOrigin);
  giveWay = drawing.giveWay;
  stopDrawing = async () => {
    stopWatching();
    await drawing.stop();
  };
}

/** Aborts the mockup exports and the draws still running and waits until each one ended, as the module stops. */
export async function stopMockupExport(): Promise<void> {
  const stop = stopDrawing;
  stopDrawing = undefined;
  const { exportJobs } = await import("./mockup-export/jobs");
  await Promise.all([stop?.(), exportJobs.stop()]);
}
