import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const BUDGETS_FILE = resolve(
  __dirname,
  "../../../../../guardrails.budgets.json",
);

/** `guardrails.budgets.json`: each area's ceilings, by name. */
const budgets = z.record(z.string(), z.record(z.string(), z.number()));

/** Reads the performance budget `name` of `area` from `guardrails.budgets.json` at the repository root: the ceiling a measurement stays under. */
export function budget(area: string, name: string): number {
  const file: unknown = JSON.parse(readFileSync(BUDGETS_FILE, "utf8"));
  const areas = new Map(Object.entries(budgets.parse(file)));
  const value = new Map(Object.entries(areas.get(area) ?? {})).get(name);
  if (value === undefined) {
    throw new TypeError(`guardrails.budgets.json holds no ${area}.${name}`);
  }
  return value;
}
