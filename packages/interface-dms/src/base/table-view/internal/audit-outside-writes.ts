import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import type { Class } from "@antelopejs/interface-core/decorators";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import type { InstanceId } from "@antelopejs/interface-database";
import { z } from "zod";
import type { AuditEvent, TableViewAuditOptions } from "../../../audit-trail";
import { OwnedRegistry } from "../../../utils/internal/owned-registry";
import { isFunction } from "../../../utils/internal/type-check";
import { TableViewMeta } from "../meta";
import {
  type AuditedValues,
  annotated,
  auditedValuesOf,
  deletedValues,
  ROW_ID,
} from "./audit";
import {
  type AuditedFieldKinds,
  type AuditedRow,
  auditedRowOf,
  changedFieldsOf,
  INTERNAL_RECORD,
  isRecordField,
  modifiedFieldsOf,
  STORED_ROW,
  type StoredRow,
  valuesOf,
} from "./audit-rows";

const KEYED_ROW = z.object({ _id: ROW_ID });

/** A table view that opted the writes made to its table outside a table view in to their values. */
interface OptedInTableView {
  schema: string;
  table: string;
  controller: ControllerClass;
}

/** The table views that opted in, each released with the module generation that declared it. */
const optedIn = new OwnedRegistry<OptedInTableView>();

/** Called with the schema and the name of a table a table view opted in. */
type OptedInTableListener = (schema: string, table: string) => void;

const optedInTableListeners = new OwnedRegistry<OptedInTableListener>();

/** The table classes the audit trail reads rows of: those with the static `table` of `Table`. */
interface ReadableTableClass {
  table(instance: InstanceId | undefined): {
    getAll(keys: string[]): { run(): Promise<readonly object[]> };
  };
}

function isReadableTableClass(
  value: Class,
): value is Class & ReadableTableClass {
  return "table" in value && isFunction(value.table);
}

function dataTableOf(controller: ControllerClass) {
  const dataMeta = GetMetadata(controller, DataAPIMeta);
  return {
    schema: dataMeta.schemaName,
    table: dataMeta.tableName || dataMeta.target.name,
    tableClass: dataMeta.tableClass,
  };
}

/**
 * Whether a table view's `audit` option records values for the writes made to
 * its table outside a table view: `outsideWrites` with some field opted in.
 *
 * @internal
 */
export function recordsOutsideWriteValues(
  audit: TableViewAuditOptions | undefined,
): boolean {
  const fields = audit?.fields ?? "none";
  return (
    audit?.outsideWrites === true &&
    fields !== "none" &&
    (fields === "all" || fields.length > 0)
  );
}

function optsIn(controller: ControllerClass): boolean {
  return recordsOutsideWriteValues(
    GetMetadata(controller, TableViewMeta).options.audit,
  );
}

function isOfTable(schema: string, table: string) {
  return (entry: OptedInTableView) =>
    entry.schema === schema && entry.table === table;
}

function tellListeners(schema: string, table: string): void {
  for (const listener of optedInTableListeners.values()) {
    try {
      listener(schema, table);
    } catch (error) {
      Logging.Error(
        `[dms] the audit trail could not ask for the rows of "${table}" before its writes: ${String(error)}`,
      );
    }
  }
}

/**
 * Registers the table view of `controller` as one whose table's writes made
 * outside a table view record values, until the module generation that
 * declared it is destroyed. A table view declared again on the same
 * controller is registered once.
 *
 * @internal
 */
export function recordOutsideWritesAudit(controller: ControllerClass): void {
  const { schema, table } = dataTableOf(controller);
  const ofTable = isOfTable(schema, table);
  if (
    optedIn.has(
      (entry) =>
        ofTable(entry) && entry.controller.location === controller.location,
    )
  ) {
    return;
  }
  const firstOfTable = !optedIn.has(ofTable);
  optedIn.add({ schema, table, controller });
  if (firstOfTable) tellListeners(schema, table);
}

/**
 * Calls `listener` with the schema and the name of each table a table view
 * opted in with `audit.outsideWrites`: at once for the tables opted in so far,
 * then for each table as its first table view opts in, again after its module
 * reloads. Returns the function that stops the calls.
 *
 * @internal
 */
export function onOptedInTable(listener: OptedInTableListener): () => void {
  optedInTableListeners.add(listener);
  const tables = new Map(
    optedIn
      .values()
      .map((entry) => [JSON.stringify([entry.schema, entry.table]), entry]),
  );
  for (const { schema, table } of tables.values()) listener(schema, table);
  return () => {
    optedInTableListeners.remove((entry) => entry === listener);
  };
}

/**
 * What the write observer needs to record the values of a write made outside
 * a table view.
 *
 * @internal
 */
export interface ObservedValueTable extends AuditedValues {
  /**
   * Reads the stored rows of `instance` that have these primary keys, by
   * key. A key with no row is left out.
   */
  readRows(
    instance: InstanceId | undefined,
    ids: readonly string[],
  ): Promise<Map<string, StoredRow>>;
}

function unionOf(
  kinds: readonly AuditedFieldKinds[],
  pick: (kind: AuditedFieldKinds) => Iterable<string>,
): Set<string> {
  return new Set(kinds.flatMap((kind) => [...pick(kind)]));
}

function combinedKinds(
  described: readonly AuditedFieldKinds[],
): AuditedFieldKinds {
  return {
    tableClass: described.find((kinds) => kinds.tableClass)?.tableClass,
    secrets: unionOf(described, (kinds) => kinds.secrets),
    encrypted: [...unionOf(described, (kinds) => kinds.encrypted)],
    localized: unionOf(described, (kinds) => kinds.localized),
    dates: unionOf(described, (kinds) => kinds.dates),
    days: unionOf(described, (kinds) => kinds.days),
    columns: unionOf(described, (kinds) => kinds.columns),
  };
}

/**
 * Whether a write outside a table view records the value of `field` for one
 * table view: as for its own writes, but under `"all"` only for a field it has
 * a column for, since such a write can set a stored field the table view never
 * shows.
 */
function recordsOutsideValue(
  values: ReturnType<typeof auditedValuesOf>,
  field: string,
): boolean {
  return (
    values.valueFields(field) &&
    (values.fields !== "all" || values.fieldKinds.columns.has(field))
  );
}

function rowReaderOf(
  table: string,
  tableClasses: readonly Class[],
): ObservedValueTable["readRows"] {
  const tableClass = tableClasses.find(isReadableTableClass);
  return async (instance, ids) => {
    if (!tableClass) {
      throw new Error(`"${table}" has no table class the audit trail can read`);
    }
    return rowsById(
      await tableClass
        .table(instance)
        .getAll([...ids])
        .run(),
    );
  };
}

/**
 * Stored rows by their primary key, as a text. A row without one is left out.
 *
 * @internal
 */
export function rowsById(rows: readonly object[]): Map<string, StoredRow> {
  const keyed = new Map<string, StoredRow>();
  for (const row of rows) {
    const key = KEYED_ROW.safeParse(row).data?._id;
    if (key !== undefined) keyed.set(key, STORED_ROW.parse(row));
  }
  return keyed;
}

/**
 * The values to record for the writes made outside a table view to `table` of
 * `schema`, or nothing when no table view over it opts in with
 * `audit.outsideWrites`. The table views that still opt in combine: a field's
 * value is recorded when any of them records it and none treats it as secret.
 *
 * @internal
 */
export function observedValueTableOf(
  schema: string,
  table: string,
): ObservedValueTable | undefined {
  const controllers = optedIn
    .values()
    .filter(isOfTable(schema, table))
    .map((entry) => entry.controller)
    .filter(optsIn);
  if (controllers.length === 0) return undefined;
  const described = controllers.map((controller) =>
    auditedValuesOf(controller),
  );
  const fieldKinds = combinedKinds(
    described.map((values) => values.fieldKinds),
  );
  const valueFields = (field: string) =>
    !fieldKinds.secrets.has(field) &&
    described.some((values) => recordsOutsideValue(values, field));
  const labelField = described
    .map((values) => values.labelField)
    .find((field) => field !== undefined && valueFields(field));
  return {
    fieldKinds,
    valueFields,
    labelField,
    recordsValues: described.some((values) => values.recordsValues),
    readRows: rowReaderOf(
      table,
      controllers.map((controller) => dataTableOf(controller).tableClass),
    ),
  };
}

/** The rows of a record a write is described from, as the database stored them. */
interface ObservedRows {
  before?: StoredRow;
  after?: StoredRow;
}

/** The record a write is described from: as stored, and as the audit trail compares it. */
interface KnownRows {
  stored: ObservedRows;
  before?: AuditedRow;
  after?: AuditedRow;
}

/**
 * The fields an observed write changed, as the audit trail names them: the
 * fields it set, with the `_internal` record a model writes replaced by the
 * modified fields it holds, and no `_id`. With both rows known, a modified
 * field is named when its value changed, and an update that names no field,
 * such as an updater that computes its value, names every field that differs.
 */
function changedNamesOf(event: AuditEvent, rows: KnownRows): string[] {
  const { stored, before, after } = rows;
  if (event.changedFields.length === 0) {
    return before && after ? changedFieldsOf(before, after) : [];
  }
  const named = event.changedFields.filter(isRecordField);
  if (!event.changedFields.includes(INTERNAL_RECORD)) return named;
  const modified = new Set(
    [stored.before, stored.after].flatMap((row) =>
      row ? modifiedFieldsOf(row) : [],
    ),
  );
  const changed =
    before && after
      ? changedFieldsOf(before, after).filter((field) => modified.has(field))
      : [...modified].filter((field) => (after?.get(field) ?? null) !== null);
  return [...new Set([...named, ...changed])];
}

function changedValues(
  event: AuditEvent,
  table: AuditedValues,
  rows: KnownRows,
): AuditEvent {
  const { before, after } = rows;
  const changedFields = changedNamesOf(event, rows);
  const valueFields = changedFields
    .filter(table.valueFields)
    .filter((field) => before || (after?.get(field) ?? null) !== null);
  const described: AuditEvent = { ...event, changedFields };
  const beforeValues = before && valuesOf(before, valueFields);
  const afterValues = after && valuesOf(after, valueFields);
  if (beforeValues) described.before = beforeValues;
  if (afterValues) described.after = afterValues;
  return annotated(described, table, after ?? before);
}

/**
 * The event of a write the write observer saw, with the values the table
 * opted in. The observer's event names the fields the write set and holds no
 * value; `rows` are the record as stored before and after the write, as far as
 * they are known.
 *
 * - A `create` holds the values the record has for the fields it set.
 * - An `update` holds the values of the fields it set, from each row known. An
 *   update that names no field, such as an updater that computes its value,
 *   names the fields that differ between the two rows when both are known.
 * - A `delete` holds the values the record had for every field that is not
 *   null, when its row before the write is known.
 *
 * A field `audit.fields` does not list, a secret and a hidden field have no
 * value. The event is left as it is when no row is known.
 *
 * @internal
 */
export function withObservedValues(
  event: AuditEvent,
  table: AuditedValues,
  rows: ObservedRows,
): AuditEvent {
  const before = rows.before && auditedRowOf(rows.before, table.fieldKinds);
  const after = rows.after && auditedRowOf(rows.after, table.fieldKinds);
  switch (event.action) {
    case "create":
    case "update":
      return before || after
        ? changedValues(event, table, { stored: rows, before, after })
        : event;
    case "delete":
      return before
        ? annotated(
            { ...event, ...deletedValues(table, before) },
            table,
            before,
          )
        : event;
    default:
      return event;
  }
}
