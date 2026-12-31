import { allowedKeysError } from "../validation";
import type { MockupIssue, MockupSpec } from "./model";
import { jsonSchema, specSchema, zodIssues } from "./model";
import { userText } from "./warning-text";

/**
 * How deep a spec's JSON may nest, objects and arrays counted alike: a node
 * nests two levels under its parent, so a tree of about forty levels fits,
 * and the compiler's recursion stays far from the stack's limit.
 */
export const MAX_JSON_DEPTH = 100;

const OPENERS = new Set(["{", "["]);
const CLOSERS = new Set(["}", "]"]);

/** How deep the valid JSON `text` nests: its brackets outside strings, counted in one pass. */
export function jsonDepth(text: string): number {
  let depth = 0;
  let deepest = 0;
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (OPENERS.has(char)) deepest = Math.max(deepest, ++depth);
    else if (CLOSERS.has(char)) depth -= 1;
  }
  return deepest;
}

/** Whether `value` holds keys: an object, not an array. */
function isKeyed(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether the parsed JSON `value` nests deeper than `limit` levels, as {@link jsonDepth} counts its text: it stops at the first value past it. */
function nestsDeeperThan(value: unknown, limit: number): boolean {
  if (Array.isArray(value)) {
    return (
      limit === 0 || value.some((child) => nestsDeeperThan(child, limit - 1))
    );
  }
  if (isKeyed(value)) {
    return (
      limit === 0 ||
      Object.values(value).some((child) => nestsDeeperThan(child, limit - 1))
    );
  }
  return false;
}

/** What reading `spec.json` gives: its spec, or why it has none. */
export type SpecRead =
  | { ok: true; spec: MockupSpec }
  | { ok: false; issues: MockupIssue[] };

/** Parses the text of `spec.json` at its boundary. */
export function parseSpec(text: string): SpecRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      issues: [
        {
          path: "",
          message: `invalid JSON: ${message}`,
          ...userText(
            "The spec is not valid JSON",
            "Fix the syntax of the file",
          ),
        },
      ],
    };
  }
  if (nestsDeeperThan(raw, MAX_JSON_DEPTH)) {
    return {
      ok: false,
      issues: [
        {
          path: "",
          message: `the spec nests deeper than ${MAX_JSON_DEPTH} levels`,
          ...userText("The spec nests too deep", "Flatten its blocks"),
        },
      ],
    };
  }
  const parsed = specSchema.safeParse(raw, { error: allowedKeysError });
  return parsed.success
    ? { ok: true, spec: parsed.data }
    : { ok: false, issues: zodIssues("", parsed.error, jsonSchema.parse(raw)) };
}
