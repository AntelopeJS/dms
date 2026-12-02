import { createHash } from "node:crypto";
import { renderDesignMarkdown } from "@antelopejs/dms-design";
import { compileProjectDesign } from "../implementations/dms-builder/engine/design";
import { defaultMockupsDir, projectDefinitions } from "../mockup";
import { renderDesignContext } from "../mockup/design-context";
import type { McpToolResult } from "./tool";

const MAX_SESSIONS = 64;

const PREAMBLE =
  "Design context of this project. It applies to every mockup, page and component you design here. It comes with the first design answer of a session, and again when it changes.";

/** The design context each session was last given, by digest, oldest session first. */
const given = new Map<string, string>();

function isNewTo(sessionId: string | undefined, digest: string): boolean {
  if (sessionId === undefined) return true;
  if (given.get(sessionId) === digest) return false;
  given.delete(sessionId);
  given.set(sessionId, digest);
  const [oldest] = given.keys();
  if (given.size > MAX_SESSIONS && oldest !== undefined) given.delete(oldest);
  return true;
}

/**
 * The design context of the project as it is now: its `DESIGN.md`, the
 * component registry and its named compositions, read as the mockup
 * validator reads them, and the rules.
 */
export async function projectDesignContext(): Promise<string> {
  const compiled = compileProjectDesign();
  const context = renderDesignContext({
    designMarkdown: compiled && renderDesignMarkdown(compiled),
    definitions: await projectDefinitions(defaultMockupsDir()),
  });
  return `${PREAMBLE}\n\n${context}`;
}

/**
 * `result` with the project's design context after it, when the session has
 * not been given that context yet: on its first design answer, and after the
 * design system or the named compositions change. A session the caller names
 * none of gets it every time. A context that cannot be read leaves `result`
 * as it is, so the tool's own answer stands.
 */
export async function withDesignContext(
  result: McpToolResult,
  sessionId: string | undefined,
): Promise<McpToolResult> {
  const context = await projectDesignContext().catch(() => undefined);
  if (context === undefined) return result;
  const digest = createHash("sha256").update(context).digest("hex");
  if (!isNewTo(sessionId, digest)) return result;
  return {
    ...result,
    content: [...result.content, { type: "text", text: context }],
  };
}
