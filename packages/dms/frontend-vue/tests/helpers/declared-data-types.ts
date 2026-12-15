import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DECLARATION = /@RegisterDataType\("(\w+)"\)/g;

function declaredIds(folder: string): string[] {
  const ids: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) ids.push(...declaredIds(path));
    else if (entry.name.endsWith(".ts")) {
      for (const match of readFileSync(path, "utf8").matchAll(DECLARATION)) {
        ids.push(match[1] ?? "");
      }
    }
  }
  return ids;
}

/** The ids `@RegisterDataType` declares in the interface's data-types folder, sorted: no module of the package lists them. */
export const DECLARED_DATA_TYPE_IDS: readonly string[] = declaredIds(
  join(import.meta.dirname, "../../../../interface-dms/src/base/data-types"),
).sort();
