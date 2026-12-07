import type {
  DataAPIMeta,
  FieldData,
  ForeignJoinedRef,
} from "@antelopejs/interface-data-api/metadata";
import {
  type Constructible,
  DatumStaticMetadata,
  getMetadata,
} from "@antelopejs/interface-database-decorators";

/**
 * The fields a model declares `hiddenFromAi`. None when it has no model, or
 * when the deployment's copy of the decorators predates the option, which the
 * peer range still accepts and which stores no `hiddenFromAi`.
 *
 * @internal
 */
export function hiddenFieldsOf(
  tableClass: Constructible | undefined,
): ReadonlySet<string> {
  if (!tableClass) return new Set();
  const metadata: Partial<Pick<DatumStaticMetadata, "hiddenFromAi">> =
    getMetadata(tableClass, DatumStaticMetadata);
  return metadata.hiddenFromAi ?? new Set();
}

function readsHiddenOwnField(
  key: string,
  meta: FieldData,
  hidden: ReadonlySet<string>,
): boolean {
  if (hidden.has(meta.dbName ?? key)) return true;
  return Object.values(meta.listable ?? {}).some((fields) =>
    fields.some((field) => hidden.has(field)),
  );
}

function joinsHiddenField(
  joined: Pick<ForeignJoinedRef, "tableClass" | "remoteField"> | undefined,
): boolean {
  return (
    joined !== undefined &&
    hiddenFieldsOf(joined.tableClass).has(joined.remoteField)
  );
}

function readsHiddenForeignRow(meta: FieldData): boolean {
  if (meta.foreign === undefined) return false;
  const [, tableClass, , , pluck, , targetJoined] = meta.foreign;
  if (targetJoined?.some((joined) => joinsHiddenField(joined))) return true;
  const hidden = hiddenFieldsOf(tableClass);
  if (hidden.size === 0) return false;
  return pluck === undefined || pluck.some((field) => hidden.has(field));
}

/**
 * The keys of a data controller's fields that read a field their model
 * declares `hiddenFromAi`, which a table view's column over each key must keep
 * from AI.
 *
 * A key reads one when its own table's field (its `dbName`, else the key) or a
 * database field it lists is hidden, when its `@Joined` remote field is hidden
 * on the joined table, or when its `@Foreign` target hides a field its `pluck`
 * keeps, or any field when it has no `pluck`, or when a `@Joined` field of the
 * target's data controller that the relation resolves (`targetJoined`) reads a
 * hidden remote field: the column carries the related row, so it hides whole.
 * A computed field is opaque, so nothing is inferred for it and its column
 * sets `ai: false` itself.
 *
 * @internal
 */
export function keysReadingHiddenFields(datameta: {
  readonly fields: DataAPIMeta["fields"];
  readonly tableClass: Constructible | undefined;
}): ReadonlySet<string> {
  const own = hiddenFieldsOf(datameta.tableClass);
  const keys = new Set<string>();
  for (const [key, meta] of Object.entries(datameta.fields)) {
    if (meta.computed !== undefined) continue;
    if (
      readsHiddenOwnField(key, meta, own) ||
      joinsHiddenField(meta.joined) ||
      readsHiddenForeignRow(meta)
    ) {
      keys.add(key);
    }
  }
  return keys;
}
