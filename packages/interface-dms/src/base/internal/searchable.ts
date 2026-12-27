import { GetMetadata } from "@antelopejs/interface-core";
import type { Class } from "@antelopejs/interface-core/decorators";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { SearchableMeta } from "../searchable";
import {
  hiddenFieldsOf,
  keysReadingHiddenFields,
} from "../table-view/internal/hidden-fields";

/**
 * Whether a controller declares `@Searchable` fields to search in.
 *
 * @internal
 */
export function hasSearchableFields(controller: Class): boolean {
  return (
    Object.keys(GetMetadata(controller, SearchableMeta).getSearchableFields())
      .length > 0
  );
}

/**
 * Whether the free-text search of a controller matches a field its model
 * declares `hiddenFromAi`, served by a column or not.
 *
 * @internal
 */
export function searchesHiddenFields(controller: Class): boolean {
  const data = GetMetadata(controller, DataAPIMeta);
  const hidden = keysReadingHiddenFields(data);
  const own = hiddenFieldsOf(data.tableClass);
  return Object.keys(
    GetMetadata(controller, SearchableMeta).getSearchableFields(),
  ).some((field) => hidden.has(field) || own.has(field));
}
