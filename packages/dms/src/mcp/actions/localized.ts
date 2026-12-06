import type { JsonValue } from "@antelopejs/interface-dms/json";
import { ownValue } from "../../utils/own-value";
import { type JsonObject, JsonObjectSchema } from "../json";
import { canonicalJson } from "./canonical";
import type { CatalogueAction } from "./catalogue";
import type { PreviewChange } from "./preview";
import { ActionRefusal } from "./refusal";

const NO_TEXT = new Set<JsonValue | undefined>([undefined, null, ""]);

/** A `@Localized` value as a record of texts by language, or `undefined` for anything else. */
function byLanguage(value: JsonValue | undefined): JsonObject | undefined {
  return JsonObjectSchema.safeParse(value).data;
}

/**
 * Refuses a value of a `@Localized` field that is not its texts by language:
 * the table's routes are called in every language, which takes a record per
 * field and writes nothing for a plain text.
 */
export function requireByLanguage(
  action: CatalogueAction,
  values: JsonObject,
): void {
  for (const field of action.localizedFields) {
    const value = ownValue(values, field);
    if (value === undefined || value === null) continue;
    if (byLanguage(value) !== undefined) continue;
    const label = action.fieldLabels.get(field) ?? field;
    throw new ActionRefusal(
      "bad_input",
      `input.values.${field}: ${label} is translated: send its text by language, such as ${JSON.stringify({ en: "…" })}.`,
    );
  }
}

/**
 * The values an edit writes on one row: each `@Localized` record laid over the
 * row's texts in the other languages, which a record sent in every language
 * would otherwise erase, without the languages it empties.
 */
export function withOtherLanguages(
  action: CatalogueAction,
  row: JsonObject,
  values: JsonObject,
): JsonObject {
  const merged: JsonObject = { ...values };
  for (const field of action.localizedFields) {
    const sent = byLanguage(ownValue(values, field));
    if (sent === undefined) continue;
    const texts = { ...byLanguage(ownValue(row, field)), ...sent };
    merged[field] = Object.fromEntries(
      Object.entries(texts).filter(([, text]) => !NO_TEXT.has(text)),
    );
  }
  return merged;
}

/** The languages one `@Localized` field's edit changes, one change each, in the order they first appear. */
export function changesByLanguage(
  change: PreviewChange,
): PreviewChange[] | undefined {
  const before = change.before === null ? {} : byLanguage(change.before);
  const after = change.after === null ? {} : byLanguage(change.after);
  if (before === undefined || after === undefined) return undefined;
  const languages = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...languages].flatMap((language) => {
    const was = ownValue(before, language) ?? null;
    const becomes = ownValue(after, language) ?? null;
    if (canonicalJson(was) === canonicalJson(becomes)) return [];
    return [{ ...change, language, before: was, after: becomes }];
  });
}
