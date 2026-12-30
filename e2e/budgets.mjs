import { readFileSync } from "node:fs";
import { fieldOf } from "./mcp-bridge.mjs";

const BUDGETS_FILE = new URL("../guardrails.budgets.json", import.meta.url);

/**
 * Reads one performance budget from `guardrails.budgets.json` at the repository root.
 *
 * @param {...string} path The keys from the root of the file down to the number
 * @returns {number} The ceiling the measurement stays under
 */
export function budget(...path) {
  /** @type {unknown} */
  let value = JSON.parse(readFileSync(BUDGETS_FILE, "utf8"));
  for (const key of path) value = fieldOf(value, key);
  if (!Number.isFinite(value)) throw new Error(`guardrails.budgets.json holds no number at ${path.join(".")}`);
  return Number(value);
}
