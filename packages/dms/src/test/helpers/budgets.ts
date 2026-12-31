import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const BUDGETS_FILE = join(__dirname, "../../../../../guardrails.budgets.json");
const level = z.record(z.string(), z.unknown());

/** The performance ceiling `guardrails.budgets.json`, at the repository root, holds at `path`. */
export function budget(...path: string[]): number {
  return z
    .number()
    .parse(
      path.reduce<unknown>(
        (value, key) => level.parse(value)[key],
        JSON.parse(readFileSync(BUDGETS_FILE, "utf8")),
      ),
    );
}
