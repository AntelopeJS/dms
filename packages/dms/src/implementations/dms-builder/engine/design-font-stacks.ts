import {
  FALLBACK_STACKS,
  type FontCategory,
  HOSTED_FONTS,
} from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import { isJsonObject } from "./design-layout";
import { TOKEN_FILES } from "./design-system-files";
import { isString } from "./scalar-guards";

type Categories = ReadonlyMap<string, FontCategory>;

/** A `fontFamily` value that names one font alone, as a string or a list, with the fallbacks of its category. */
function completedStack(value: DesignJson, categories: Categories): DesignJson {
  const [family, ...others] = Array.isArray(value) ? value : [value];
  const category =
    isString(family) && others.length === 0
      ? categories.get(family.toLowerCase())
      : undefined;
  return isString(family) && category !== undefined
    ? [family, ...FALLBACK_STACKS[category]]
    : value;
}

/** `patch` with its fonts completed. `written` is the same group once patched, which holds the type of each token. */
function completedGroup(
  patch: DesignJsonObject,
  written: DesignJsonObject,
  inherited: DesignJson | undefined,
  categories: Categories,
): DesignJsonObject {
  const members = new Map(Object.entries(written));
  const type = members.get("$type") ?? inherited;
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => {
      const member = members.get(key);
      if (key === "$value" && type === "fontFamily") {
        return [key, completedStack(value, categories)];
      }
      return !key.startsWith("$") &&
        isJsonObject(value) &&
        member !== undefined &&
        isJsonObject(member)
        ? [key, completedGroup(value, member, type, categories)]
        : [key, value];
    }),
  );
}

/**
 * The update with each `fontFamily` token it sets to one font alone, a font
 * the builder hosts or `fetched` names, followed by the fallbacks of that
 * font's category. The type is the one the token has in `written`, the tokens
 * once the update is applied, so a patch may leave it out. A stack given with
 * fallbacks stays as given, and an update with nothing to complete is answered
 * as it came.
 */
export function withCategoryFallbacks(
  update: DesignUpdate,
  written: DesignDocument["tokens"],
  fetched: Categories,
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
    if (patch !== undefined) {
      tokens[file] = completedGroup(
        patch,
        written[file],
        undefined,
        categories,
      );
    }
  }
  return JSON.stringify(tokens) === JSON.stringify(update.tokens)
    ? update
    : { ...update, tokens };
}
