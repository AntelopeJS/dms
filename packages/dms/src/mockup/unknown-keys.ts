import { z } from "zod";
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

function singular(word: string): string {
  const base = word.endsWith("ies")
    ? `${word.slice(0, -3)}y`
    : word.replace(/s$/, "");
  return `${base.charAt(0).toUpperCase()}${base.slice(1)}`;
}

function valueAt(root: Json, path: readonly Segment[]): Json | undefined {
  let current: Json | undefined = root;
  for (const segment of path) {
    if (Array.isArray(current)) current = current[Number(segment)];
    else if (isJsonObject(current)) current = current[String(segment)];
    else return undefined;
  }
  return current;
}

/**
 * What a row names the dropped key by: the key alone at the top level, and a
 * nested key as its owner, such as `Field ref`, then the key, with no path.
 */
function ownerOf(
  blockType: string,
  written: Json,
  path: readonly Segment[],
): string {
  if (path.length === 1) return blockType;
  const holder = z.string().safeParse(path.at(-3));
  const owner = valueAt(written, path.slice(0, -1));
  const id = z
    .string()
    .safeParse(isJsonObject(owner) ? (owner.id ?? owner.name) : undefined);
  if (holder.success && id.success) {
    return `${singular(holder.data)} ${id.data}`;
  }
  return blockType;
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
          path.length === 1
            ? `${blockType} does not know the key "${path[0]}"`
            : `${ownerOf(blockType, written, path)} does not know the key ${path.at(-1)}`,
          "Remove the key",
        ),
      };
    });
}
