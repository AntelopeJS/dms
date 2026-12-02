import { DesignError } from "../design-error";
import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  parseJson,
  property,
} from "../json";

/** A token found in a DTCG-like file, with the type its group gives when it has none. */
export interface FoundToken {
  readonly path: readonly string[];
  readonly type: string | undefined;
  readonly value: JsonValue;
  readonly extensions: JsonObject | undefined;
}

/** The JSON of a file an importer reads, or a DesignError naming the file. */
export function parseFile(name: string, text: string): JsonValue {
  const json = parseJson(text);
  if (json instanceof Error)
    throw new DesignError([
      { file: name, message: `is not valid JSON: ${json.message}` },
    ]);
  return json;
}

/**
 * The tokens of a DTCG tree: every object with `$value`, or with `value` and
 * `type` in the legacy form Tokens Studio writes. Keys that start with `$`
 * are metadata, not groups.
 */
export function walkTokens(
  tree: JsonValue,
  legacy = false,
  path: readonly string[] = [],
  inherited?: string,
): FoundToken[] {
  if (!isJsonObject(tree)) return [];
  const declared = property(tree, legacy ? "type" : "$type");
  const type = isString(declared) ? declared : inherited;
  const valueKey = legacy ? "value" : "$value";
  const value = property(tree, valueKey);
  if (
    path.length > 0 &&
    value !== undefined &&
    (!legacy || isString(declared))
  ) {
    const extensions = property(tree, "$extensions");
    return [
      {
        path,
        type,
        value,
        extensions:
          extensions !== undefined && isJsonObject(extensions)
            ? extensions
            : undefined,
      },
    ];
  }
  return Object.entries(tree).flatMap(([key, child]) =>
    key.startsWith("$") ? [] : walkTokens(child, legacy, [...path, key], type),
  );
}
