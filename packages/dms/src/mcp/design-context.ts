import { createHash } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import { defaultMockupsDir, projectDefinitions } from "../mockup";
import { renderDesignContext } from "../utils/design-context";
import type { McpToolResult } from "./tool";

const MAX_SESSIONS = 64;

const PREAMBLE =
  "Design context of this project. It applies to every mockup, page and component you design here. It comes with the first design answer of a session, and again when it changes.";

const lastDigestBySession = new Map<string, string>();

function isNewTo(sessionId: string | undefined, digest: string): boolean {
  if (sessionId === undefined) return true;
  if (lastDigestBySession.get(sessionId) === digest) return false;
  lastDigestBySession.delete(sessionId);
  lastDigestBySession.set(sessionId, digest);
  const [oldest] = lastDigestBySession.keys();
  if (lastDigestBySession.size > MAX_SESSIONS && oldest !== undefined) {
    lastDigestBySession.delete(oldest);
  }
  return true;
}

async function projectDesignContext(
  mockup: string | undefined,
): Promise<string> {
  const { compileProjectDesign, resolveDesignSystem } =
    await import("../implementations/dms-builder/engine");
  const system = resolveDesignSystem(mockup) ?? resolveDesignSystem(undefined);
  const compiled = compileProjectDesign(system?.directory);
  const context = renderDesignContext({
    compiled,
    namedCompositions: await projectDefinitions(defaultMockupsDir()),
  });
  return `${PREAMBLE}\n\n${context}`;
}

/**
 * `result` with the project's design context after it, when the session has
 * not been given that context yet: on its first design answer, and after the
 * design system or the named compositions change. A call that names a
 * `mockup` gets the design system that mockup uses, the platform's when no
 * mockup has the name. With no `sessionId`, every call gets it. A context that cannot be read leaves
 * `result` as it is, so the tool's own answer stands, and the backend log
 * says why.
 */
export async function withDesignContext(
  result: McpToolResult,
  sessionId: string | undefined,
  mockup?: string,
): Promise<McpToolResult> {
  const context = await projectDesignContext(mockup).catch((error: unknown) => {
    Logging.Warn(
      `[DMS] The design context was left out of an MCP answer: ${String(error)}`,
    );
    return undefined;
  });
  if (context === undefined) return result;
  const digest = createHash("sha256").update(context).digest("hex");
  if (!isNewTo(sessionId, digest)) return result;
  return {
    ...result,
    content: [...result.content, { type: "text", text: context }],
  };
}
