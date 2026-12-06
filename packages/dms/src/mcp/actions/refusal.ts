import { jsonResult, type McpToolResult } from "../tool";

/** An action tool refused: `code` names why, `detail` tells the agent what to do instead. */
export class ActionRefusal extends Error {
  constructor(
    readonly code: string,
    readonly detail: string,
  ) {
    super(code);
  }
}

/** The answer of a refused action call. */
export function refusalResult(refusal: ActionRefusal): McpToolResult {
  return jsonResult(
    { ok: false, error: { code: refusal.code, detail: refusal.detail } },
    true,
  );
}
