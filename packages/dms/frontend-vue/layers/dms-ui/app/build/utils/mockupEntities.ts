import { isString } from "../../../../dms-core/app/utils/type-check";
import { isJsonObject, type JsonObject } from "./json";
import { isRecord } from "./recordGuards";

/** The types a field of a spec entity takes. */
export const MOCKUP_FIELD_TYPES = [
  "string",
  "number",
  "price",
  "boolean",
  "date",
  "email",
  "url",
  "enum",
  "ref",
] as const;

/** A field type of an entity. */
export type MockupFieldType = (typeof MOCKUP_FIELD_TYPES)[number];

export interface MockupEntityField {
  name: string;
  type: MockupFieldType;
  /** The entity a `ref` points to; set on a `ref` alone. */
  to?: string;
  /** The values an `enum` takes, at least one; set on an `enum` alone. */
  values?: string[];
}

/** An entity of the spec's data model: a table of the mockup's database. */
export interface MockupEntityState {
  name: string;
  tenantScoped?: true;
  /** `id` first (declared, else implied `{ name: "id", type: "string" }`), then the declared fields in spec order. */
  fields: MockupEntityField[];
  /** The rows of every fixture pointing to it, pages in spec order then fixture keys in order; a row whose `id` an earlier row has is dropped. */
  rows: JsonObject[];
  /** The ids of the pages holding a fixture that points to it, in spec order, each once. */
  pages: string[];
}

function isFieldType(value: unknown): value is MockupFieldType {
  const types: readonly unknown[] = MOCKUP_FIELD_TYPES;
  return types.includes(value);
}

function isEnumValues(value: Parameters<typeof isString>[0]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isString);
}

/** Whether `value` is a field: a `ref` names its target and an `enum` its values, and no other type carries either. */
function isEntityField(value: unknown): value is MockupEntityField {
  if (!isRecord(value) || !isString(value.name) || !isFieldType(value.type)) {
    return false;
  }
  const { type, to, values } = value;
  return (
    (type === "ref" ? isString(to) : to === undefined) &&
    (type === "enum" ? isEnumValues(values) : values === undefined)
  );
}

function isEntity(value: unknown): value is MockupEntityState {
  return (
    isRecord(value) &&
    isString(value.name) &&
    (value.tenantScoped === undefined || value.tenantScoped === true) &&
    Array.isArray(value.fields) &&
    value.fields.every(isEntityField) &&
    Array.isArray(value.rows) &&
    value.rows.every(isJsonObject) &&
    Array.isArray(value.pages) &&
    value.pages.every(isString)
  );
}

/** Whether `value` is a list of entities, each field, row and page id of them read. */
export function isMockupEntities(value: unknown): value is MockupEntityState[] {
  return Array.isArray(value) && value.every(isEntity);
}
