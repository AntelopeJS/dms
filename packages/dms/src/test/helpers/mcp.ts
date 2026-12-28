import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const MODULE_ROOT = join(__dirname, "../../..");
const BRIDGE_CONFIG = "node_modules/.cache/dms/mcp.json";
const PERMISSION_BITS = 0o777;

const BridgeConfigSchema = z.object({ url: z.string(), token: z.string() });

export function readBridgeConfig(
  projectPath: string = MODULE_ROOT,
): z.infer<typeof BridgeConfigSchema> {
  if (projectPath === MODULE_ROOT && process.env.DMS_TEST_NO_BRIDGE) {
    throw new Error(
      "This shard's DMS writes no MCP bridge file. Name the spec integration/mcp-* or integration/builder.*, so scripts/test-shards.mjs runs it in the shard that has one.",
    );
  }
  return BridgeConfigSchema.parse(
    JSON.parse(readFileSync(join(projectPath, BRIDGE_CONFIG), "utf8")),
  );
}

/** Points the bridge config at a new process token, as a fresh start would. */
export function rewriteBridgeToken(
  token: string,
  projectPath: string = MODULE_ROOT,
): void {
  const path = join(projectPath, BRIDGE_CONFIG);
  const config = z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(readFileSync(path, "utf8")));
  writeFileSync(path, JSON.stringify({ ...config, token }));
}

export function fileMode(path: string): number {
  return statSync(path).mode & PERMISSION_BITS;
}

/**
 * The access entries `icacls` lists for a file on Windows, lower-cased, with
 * `(I)` marking each entry inherited from the folder.
 */
export function windowsAccessEntries(path: string): string[] {
  const listing = execFileSync("icacls", [path], { encoding: "utf8" });
  const [entries = ""] = listing.split(/\r?\n\s*\r?\n/);
  return entries
    .slice(path.length)
    .split(/\r?\n/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "");
}

export function readOptionalText(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}
