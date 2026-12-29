import { createHash } from "node:crypto";
import {
  type Constructible,
  EncryptionModifier,
  fromDatabase,
  getModifiedFields,
  HashModifier,
  LocalizationModifier,
  toPlainData,
} from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import type { AuditValueKind } from "../../../audit-trail";
import type { JsonValue } from "../../../json";
import { DateType } from "../../data-types/default/numbers";
import { SecretType } from "../../data-types/field-types";
import type { TableViewMeta } from "../meta";
import { hiddenFieldsOf } from "./hidden-fields";

const INTERNAL_FIELD_PREFIX = "_";
/**
 * The record a model writes the fields of its modifiers under.
 *
 * @internal
 */
export const INTERNAL_RECORD = "_internal";

const JSON_VALUE: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JSON_VALUE),
    z.record(z.string(), JSON_VALUE),
  ]),
);
const JSON_ROW = z.record(z.string(), JSON_VALUE);
const MODIFIER_DATA = z.object({
  _internal: z.object({ data: JSON_ROW }),
});

/**
 * A row as the audit trail compares it: each field it stores, by name,
 * whether it is stored as itself or by a modifier under `_internal.data`
 * (`@Localized()`, `@Encrypted()`, `@Hashed()`). An encrypted field holds a
 * digest of its value, so a field written again with the same value reads
 * unchanged. Keys starting with `_`, such as `_id`, are read but are not
 * fields a write changes.
 *
 * @internal
 */
export type AuditedRow = Map<string, JsonValue>;

/** @internal */
export const STORED_ROW = z.record(z.string(), z.unknown());

/**
 * A row as the database answers it, `_internal` included.
 *
 * @internal
 */
export type StoredRow = z.output<typeof STORED_ROW>;

/** Which fields of one table the audit trail reads with care. */
export interface AuditedFieldKinds {
  tableClass?: Constructible;
  /**
   * Fields whose value is never recorded: hashed, encrypted or `SecretType`,
   * declared `hiddenFromAi` on the model, or shown by a column with `ai: false`.
   */
  secrets: Set<string>;
  encrypted: string[];
  /** Fields stored as texts by language: `@Localized()`. */
  localized: Set<string>;
  /** Fields the table view shows as dates. */
  dates: Set<string>;
  /** Fields the table view shows as days with no time (`dayOnly`). */
  days: Set<string>;
  /** Fields the table view has a column for. */
  columns: Set<string>;
}

function modifiedFields(
  tableClass: Constructible | undefined,
  modifier:
    | typeof HashModifier
    | typeof EncryptionModifier
    | typeof LocalizationModifier,
): string[] {
  if (!tableClass) return [];
  return getModifiedFields(tableClass.prototype, modifier).map(String);
}

/**
 * The kinds of the fields of `tableClass`, by the name a row stores them
 * under: `storedNameOf` turns the key of one of the table view's columns into
 * that name.
 *
 * @internal
 */
export function auditedFieldKindsOf(
  tableClass: Constructible | undefined,
  meta: TableViewMeta,
  storedNameOf: (key: string) => string,
): AuditedFieldKinds {
  const encrypted = modifiedFields(tableClass, EncryptionModifier);
  const secrets = new Set([
    ...encrypted,
    ...modifiedFields(tableClass, HashModifier),
    ...hiddenFieldsOf(tableClass),
  ]);
  const dates = new Set<string>();
  const days = new Set<string>();
  const columns = new Set<string>();
  for (const [key, column] of Object.entries(meta.columns)) {
    const field = storedNameOf(key);
    columns.add(field);
    if (column.type instanceof SecretType || column.ai === false) {
      secrets.add(field);
    }
    if (column.type instanceof DateType) {
      (column.type.options.dayOnly ? days : dates).add(field);
    }
  }
  const localized = new Set(modifiedFields(tableClass, LocalizationModifier));
  return { tableClass, secrets, encrypted, localized, dates, days, columns };
}

/**
 * How the audit log writes each of `fields` that is not a plain value, or
 * nothing when every one is.
 *
 * @internal
 */
export function valueKindsOf(
  fields: string[],
  kinds: AuditedFieldKinds,
): Record<string, AuditValueKind> | undefined {
  const entries = fields.flatMap((field): [string, AuditValueKind][] => {
    if (kinds.secrets.has(field)) return [[field, "secret"]];
    if (kinds.localized.has(field)) return [[field, "localized"]];
    if (kinds.days.has(field)) return [[field, "day"]];
    if (kinds.dates.has(field)) return [[field, "date"]];
    return [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function digestOf(value: JsonValue): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function decryptedDigests(
  stored: StoredRow,
  kinds: AuditedFieldKinds,
): Map<string, string> {
  const { tableClass, encrypted } = kinds;
  if (!tableClass || encrypted.length === 0) return new Map();
  try {
    const plain = toPlainData(fromDatabase(stored, tableClass));
    const values = new Map(
      Object.entries(JSON_ROW.parse(JSON.parse(JSON.stringify(plain)))),
    );
    return new Map(
      encrypted.map((field) => [field, digestOf(values.get(field) ?? null)]),
    );
  } catch {
    return new Map();
  }
}

/**
 * The fields a stored row keeps through a modifier, under `_internal.data`
 * (`@Localized()`, `@Encrypted()`, `@Hashed()`).
 *
 * @internal
 */
export function modifiedFieldsOf(stored: StoredRow): string[] {
  const json = JSON_ROW.parse(JSON.parse(JSON.stringify(stored)));
  return Object.keys(MODIFIER_DATA.safeParse(json).data?._internal.data ?? {});
}

/**
 * Whether `field` is one a write changes: not `_id`, `_internal` or another
 * key starting with `_`.
 *
 * @internal
 */
export function isRecordField(field: string): boolean {
  return !field.startsWith(INTERNAL_FIELD_PREFIX);
}

/**
 * The fields of a stored row, as the audit trail compares them.
 *
 * @internal
 */
export function auditedRowOf(
  stored: StoredRow,
  kinds: AuditedFieldKinds,
): AuditedRow {
  const json = JSON_ROW.parse(JSON.parse(JSON.stringify(stored)));
  const row: AuditedRow = new Map(
    Object.entries(json).filter(([field]) => field !== INTERNAL_RECORD),
  );
  const modified = MODIFIER_DATA.safeParse(json).data?._internal.data ?? {};
  for (const [field, value] of Object.entries(modified)) row.set(field, value);
  for (const [field, digest] of decryptedDigests(stored, kinds)) {
    row.set(field, digest);
  }
  return row;
}

function sameValue(
  left: JsonValue | undefined,
  right: JsonValue | undefined,
): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

/**
 * The fields of a row a write can change: every key but `_id` and the other
 * keys starting with `_`.
 *
 * @internal
 */
export function recordFieldsOf(row: AuditedRow): string[] {
  return [...row.keys()].filter(isRecordField);
}

/**
 * The fields a write changed: every field a created row sets, or the fields
 * whose value differs between the row before and after.
 *
 * @internal
 */
export function changedFieldsOf(
  before: AuditedRow | undefined,
  after: AuditedRow,
): string[] {
  if (!before) {
    return recordFieldsOf(after).filter((field) => after.get(field) !== null);
  }
  const fields = new Set([...recordFieldsOf(before), ...recordFieldsOf(after)]);
  return [...fields].filter(
    (field) => !sameValue(before.get(field), after.get(field)),
  );
}

/**
 * The values of `fields` in `row`, or nothing for no field.
 *
 * @internal
 */
export function valuesOf(
  row: AuditedRow,
  fields: string[],
): Record<string, JsonValue> | undefined {
  if (fields.length === 0) return undefined;
  return Object.fromEntries(
    fields.map((field) => [field, row.get(field) ?? null]),
  );
}
