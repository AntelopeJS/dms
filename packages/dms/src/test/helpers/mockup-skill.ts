import { readFileSync } from "node:fs";
import path from "node:path";

/** The text of the `dms-mockup` skill that the package ships. */
export function readMockupSkill(): string {
  return readFileSync(
    path.resolve(__dirname, "../../../skills/dms-mockup/SKILL.md"),
    "utf8",
  );
}
