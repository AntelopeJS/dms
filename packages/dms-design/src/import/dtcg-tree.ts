import { DesignError } from "../design-error";
import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  parseJson,
  property,
} from "../json";

export interface FoundToken {
  readonly path: readonly string[];
  readonly type: string | undefined;
  readonly value: JsonValue;
  readonly extensions: JsonObject | undefined;
}

export function parseFile(name: string, text: string): JsonValue {
  const json = parseJson(text);
  if (json instanceof Error)
    throw new DesignError([
      { file: name, message: `is not valid JSON: ${json.message}` },
    ]);
  return json;
}

export function walkTokens(
  tree: JsonValue,
  legacyTokensStudio = false,
  path: readonly string[] = [],
  inherited?: string,
): FoundToken[] {
  if (!isJsonObject(tree)) return [];
  const declared = property(tree, legacyTokensStudio ? "type" : "$type");
  const type = isString(declared) ? declared : inherited;
  const valueKey = legacyTokensStudio ? "value" : "$value";
  const value = property(tree, valueKey);
  if (
    path.length > 0 &&
    value !== undefined &&
    (!legacyTokensStudio || isString(declared))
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
    key.startsWith("$")
      ? []
      : walkTokens(child, legacyTokensStudio, [...path, key], type),
  );
}
