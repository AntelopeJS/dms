import { z } from "zod";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import type { McpConfig } from "../config";
import { ownValue } from "../utils/own-value";
import type { McpTool, McpToolEffect } from "./tool";

export type McpAccess = NonNullable<McpConfig["access"]>;

/** The access levels of an MCP session, from the narrowest to the widest. */
export const McpAccessSchema = z.enum([
  "safe",
  "full",
]) satisfies z.ZodType<McpAccess>;

const EFFECTS_BY_ACCESS: Readonly<
  Record<McpAccess, ReadonlySet<McpToolEffect>>
> = {
  safe: new Set<McpToolEffect>(["read", "builder"]),
  full: new Set<McpToolEffect>(["read", "builder", "project"]),
};

/** Whether a local session with this access may list and call the tool. */
export function isToolAllowed(tool: McpTool, access: McpAccess): boolean {
  return ownValue(EFFECTS_BY_ACCESS, access)?.has(tool.effect) ?? false;
}

/**
 * Whether a member token with this scope may list and call the tool: only
 * `data` tools, and with a `read` scope only those that only read.
 */
export function isToolAllowedForMember(
  tool: McpTool,
  scope: MemberTokenScope,
): boolean {
  if (tool.effect !== "data") return false;
  return scope === "read-write" || tool.readOnly === true;
}

/**
 * The access one request runs with: the stricter of the project's configured
 * `mcp.access` and the access its client asked for. A client can narrow its
 * access, never widen it; a missing or unknown request keeps the configured one.
 *
 * @param requested The access the client's bridge relayed, as it came.
 */
export function narrowedAccess(
  configured: McpAccess,
  requested: string | undefined,
): McpAccess {
  const asked = McpAccessSchema.safeParse(requested).data;
  if (asked === undefined) return configured;
  const levels = McpAccessSchema.options;
  return levels.indexOf(asked) < levels.indexOf(configured)
    ? asked
    : configured;
}
