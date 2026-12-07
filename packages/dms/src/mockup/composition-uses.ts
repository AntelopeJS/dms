import { readdir } from "node:fs/promises";
import { compositionNameSchema } from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import { COMPOSITION_TYPE } from "./compositions";
import { type JsonObject, type MockupName, parseMockupName } from "./model";
import { parseSpecObject, readSpecText } from "./source";

/** How many Compositions of one mockup use a named composition. */
export interface MockupUses {
  mockup: string;
  places: number;
}

const nodeSchema = z.looseObject({
  type: z.string().optional().catch(undefined),
  options: z
    .looseObject({ uses: compositionNameSchema.optional().catch(undefined) })
    .optional()
    .catch(undefined),
  children: z.array(z.unknown()).optional().catch(undefined),
});
const pagesSchema = z.looseObject({
  pages: z.array(z.unknown()).catch([]),
});
const pageSchema = z.looseObject({
  tree: z.array(z.unknown()).optional().catch(undefined),
});

/** The uses each named composition has in `spec`; a page entry that is no page counts none, the others still count. */
function usesIn(spec: JsonObject | undefined): Map<string, number> {
  const counted = new Map<string, number>();
  const pending: unknown[] = [];
  for (const page of pagesSchema.parse(spec ?? {}).pages) {
    for (const node of pageSchema.safeParse(page).data?.tree ?? []) {
      pending.push(node);
    }
  }
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const node = nodeSchema.safeParse(next).data;
    if (!node) continue;
    const name = node.options?.uses;
    if (node.type === COMPOSITION_TYPE && name) {
      counted.set(name, (counted.get(name) ?? 0) + 1);
    }
    for (const child of node.children ?? []) pending.push(child);
  }
  return counted;
}

/** The uses of the mockup `mockup`, or none when its spec does not read or counting it fails, so one mockup never breaks the list. */
async function usesOfMockup(
  mockupsDir: string,
  mockup: MockupName,
): Promise<Map<string, number>> {
  try {
    const text = await readSpecText(mockupsDir, mockup);
    return text === undefined ? new Map() : usesIn(parseSpecObject(text));
  } catch {
    return new Map();
  }
}

/**
 * Where the mockups of `mockupsDir` use each named composition: by name, the
 * mockups whose Compositions use it and how many, by mockup name. A mockup
 * whose spec does not read counts none, and never hides the others; a
 * mockups folder that does not list counts none at all.
 */
export async function compositionUses(
  mockupsDir: string,
): Promise<Map<string, MockupUses[]>> {
  let names: string[];
  try {
    names = await readdir(mockupsDir);
  } catch {
    return new Map();
  }
  const found = new Map<string, MockupUses[]>();
  for (const raw of names.sort()) {
    const mockup = parseMockupName(raw);
    if (!mockup) continue;
    for (const [name, places] of await usesOfMockup(mockupsDir, mockup)) {
      found.set(name, [...(found.get(name) ?? []), { mockup, places }]);
    }
  }
  return found;
}
