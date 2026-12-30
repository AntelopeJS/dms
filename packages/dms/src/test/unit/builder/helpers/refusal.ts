import type {
  BuilderError,
  OpResult,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";

export const McpRefusalSchema = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string(), detail: z.string() }),
});

export function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

export function pointersOf<T>(result: OpResult<T>): string[] {
  return !result.ok && result.error.code === "invalid_config"
    ? result.error.issues.map((issue) => issue.pointer)
    : [];
}

/** The issues of an `invalid_config` refusal, failing on any other outcome. */
export function invalidConfigIssues(
  result: OpResult<unknown>,
): ValidationIssue[] {
  if (result.ok || result.error.code !== "invalid_config") {
    throw new Error(
      `expected an invalid_config refusal, got ${JSON.stringify(result)}`,
    );
  }
  return result.error.issues;
}

/** The sentence a refused configuration step answers with; empty for a result that is not that refusal. */
export function refusalOf(result: OpResult<unknown>): string {
  if (result.ok || result.error.code !== "invalid_config") {
    return "";
  }
  return result.error.issues.map(({ message }) => message).join("\n");
}

/** Runs `body` and returns the Error it threw, or throws if it returned without throwing. */
export function thrownError(body: () => void): Error {
  try {
    body();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw error;
  }
  throw new Error("expected a throw");
}
