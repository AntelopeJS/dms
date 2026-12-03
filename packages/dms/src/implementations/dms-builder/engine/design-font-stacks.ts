import {
  FALLBACK_STACKS,
  type FontCategory,
  HOSTED_FONTS,
} from "@antelopejs/dms-design";
import type {
  DesignJson,
  DesignJsonObject,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { TOKEN_FILES } from "./design-layout";

const GROUP = z.record(z.string(), z.json());
const ONE_FONT = z.looseObject({
  $type: z.literal("fontFamily"),
  $value: z.tuple([z.string()]),
});

function completed(
  node: DesignJson,
  categories: ReadonlyMap<string, FontCategory>,
): DesignJson {
  if (Array.isArray(node)) {
    return node.map((item) => completed(item, categories));
  }
  const group = GROUP.safeParse(node);
  if (!group.success) return node;
  const token = ONE_FONT.safeParse(group.data);
  if (token.success) {
    const [family] = token.data.$value;
    const category = categories.get(family.toLowerCase());
    return category === undefined
      ? node
      : { ...group.data, $value: [family, ...FALLBACK_STACKS[category]] };
  }
  return completedObject(group.data, categories);
}

function completedObject(
  patch: DesignJsonObject,
  categories: ReadonlyMap<string, FontCategory>,
): DesignJsonObject {
  return Object.fromEntries(
    Object.entries(patch).map(([key, child]) => [
      key,
      completed(child, categories),
    ]),
  );
}

/**
 * The update with each `fontFamily` token it sets to one font alone, a font
 * the builder hosts or `fetched` names, followed by the fallbacks of that
 * font's category. A stack given with fallbacks stays as given, and an
 * update with nothing to complete is answered as it came.
 */
export function withCategoryFallbacks(
  update: DesignUpdate,
  fetched: ReadonlyMap<string, FontCategory>,
): DesignUpdate {
  if (update.tokens === undefined) return update;
  const categories = new Map<string, FontCategory>([
    ...HOSTED_FONTS.map((font): [string, FontCategory] => [
      font.family.toLowerCase(),
      font.category,
    ]),
    ...[...fetched].map(([family, category]): [string, FontCategory] => [
      family.toLowerCase(),
      category,
    ]),
  ]);
  const tokens: NonNullable<DesignUpdate["tokens"]> = {};
  for (const file of TOKEN_FILES) {
    const patch = update.tokens[file];
    if (patch !== undefined) tokens[file] = completedObject(patch, categories);
  }
  return JSON.stringify(tokens) === JSON.stringify(update.tokens)
    ? update
    : { ...update, tokens };
}
