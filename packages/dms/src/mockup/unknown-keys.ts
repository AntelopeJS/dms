import type { z } from "zod";
import type { Json, MockupWarning } from "./model";
import { userText } from "./warning-text";
import { isJsonObject, jsonPointer, jsonSchema } from "./model";

type Segment = string | number;

function collectDropped(
  written: Json,
  kept: Json,
  at: readonly Segment[],
  found: Segment[][],
): void {
  if (Array.isArray(written)) {
    if (!Array.isArray(kept) || kept.length !== written.length) return;
    written.forEach((item, index) => {
      collectDropped(item, kept[index], [...at, index], found);
    });
    return;
  }
  if (!isJsonObject(written) || !isJsonObject(kept)) return;
  for (const [key, value] of Object.entries(written)) {
    if (Object.hasOwn(kept, key)) {
      collectDropped(value, kept[key], [...at, key], found);
    } else {
      found.push([...at, key]);
    }
  }
}

/** What `schema` keeps of `written`, as JSON; undefined when `written` breaks it. */
function keptBy(schema: z.ZodType, written: Json): Json | undefined {
  const parsed = schema.safeParse(written);
  if (!parsed.success) return undefined;
  const kept = jsonSchema.safeParse(
    JSON.parse(JSON.stringify(parsed.data ?? null)),
  );
  return kept.success ? kept.data : undefined;
}

/**
 * A warning for each key of `written`, the options of a `blockType` node at
 * `pointer`, that `schema` does not declare and so drops: the block draws
 * nothing from it. `skip` names the top-level keys the mockup reads itself.
 * None when `written` breaks the schema, whose issues say what is wrong. A
 * value the schema turns into another shape is not compared.
 */
export function unknownKeyWarnings(
  blockType: string,
  written: Json,
  schema: z.ZodType,
  pointer: string,
  skip: ReadonlySet<string> = new Set(),
): MockupWarning[] {
  const kept = keptBy(schema, written);
  if (kept === undefined) return [];
  const found: Segment[][] = [];
  collectDropped(written, kept, [], found);
  return found
    .filter((path) => !(path.length === 1 && skip.has(String(path[0]))))
    .map((path) => {
      const at = `${pointer}${jsonPointer(path)}`;
      return {
        path: at,
        message: `${blockType} does not know the key "${path.join(".")}", so the mockup draws nothing from it`,
        fix: `remove the key, { "op": "remove", "path": ${JSON.stringify(at)} }, or move what it says to an option ${blockType} has`,
        ...userText(
          `${blockType} does not know the key "${path.join(".")}"`,
          "Remove the key",
        ),
      };
    });
}
