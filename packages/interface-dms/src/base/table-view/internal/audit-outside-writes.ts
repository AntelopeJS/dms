import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import type { Class } from "@antelopejs/interface-core/decorators";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import type { InstanceId } from "@antelopejs/interface-database";
import { z } from "zod";
import type { AuditEvent } from "../../../audit-trail";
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
  type StoredRow,
  valuesOf,
} from "./audit-rows";

const KEY_SEPARATOR = "\u0000";
const STORED_ROW = z.record(z.string(), z.unknown());
const KEYED_ROW = z.object({ _id: ROW_ID });

/** The controllers of the table views that opted in, by table, then by route. */
const optedIn = new Map<string, Map<string, ControllerClass>>();

/** Called with the schema and the name of a table a table view opted in. */
type OptedInTableListener = (schema: string, table: string) => void;

const optedInTableListeners = new Set<OptedInTableListener>();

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

function tableKeyOf(schema: string, table: string): string {
  return `${schema}${KEY_SEPARATOR}${table}`;
}

function tableOfKey(key: string): [schema: string, table: string] {
  const separator = key.indexOf(KEY_SEPARATOR);
  return [key.slice(0, separator), key.slice(separator + 1)];
}

function dataTableOf(controller: ControllerClass) {
  const dataMeta = GetMetadata(controller, DataAPIMeta);
  const table = dataMeta.tableName || dataMeta.target.name;
  return {
    schema: dataMeta.schemaName,
    table,
    key: tableKeyOf(dataMeta.schemaName, table),
    tableClass: dataMeta.tableClass,
  };
}

function optsIn(controller: ControllerClass): boolean {
  return (
    GetMetadata(controller, TableViewMeta).options.audit?.outsideWrites === true
  );
}

/**
 * Registers the table view of `controller` as one whose table's writes made
 * outside a table view record values. A module that loads again replaces its
 * entry, which is keyed by the controller's `location`.
 *
 * @internal
 */
export function recordOutsideWritesAudit(controller: ControllerClass): void {
  const { schema, table, key } = dataTableOf(controller);
  const registered = optedIn.get(key);
  const controllers = registered ?? new Map<string, ControllerClass>();
  controllers.set(controller.location, controller);
  optedIn.set(key, controllers);
  if (registered) return;
  for (const listener of optedInTableListeners) listener(schema, table);
}

/**
 * Calls `listener` once with the schema and the name of each table a table
 * view opted in with `audit.outsideWrites`: at once for the tables opted in so
 * far, then for each table as its first table view opts in. Returns the
 * function that stops the calls.
 *
 * @internal
 */
export function onOptedInTable(listener: OptedInTableListener): () => void {
  optedInTableListeners.add(listener);
  for (const key of optedIn.keys()) listener(...tableOfKey(key));
  return () => {
    optedInTableListeners.delete(listener);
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
  };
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
  const registered = optedIn.get(tableKeyOf(schema, table));
  const controllers = [...(registered?.values() ?? [])].filter(optsIn);
  if (controllers.length === 0) return undefined;
  const described = controllers.map((controller) =>
    auditedValuesOf(controller),
  );
  const fieldKinds = combinedKinds(
    described.map((values) => values.fieldKinds),
  );
  const valueFields = (field: string) =>
    !fieldKinds.secrets.has(field) &&
    described.some((values) => values.valueFields(field));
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

function changedValues(
  event: AuditEvent,
  table: AuditedValues,
  rows: { before?: AuditedRow; after?: AuditedRow },
): AuditEvent {
  const { before, after } = rows;
  const named = event.changedFields.length > 0;
  const changedFields =
    !named && before && after
      ? changedFieldsOf(before, after)
      : event.changedFields;
  const valueFields = changedFields.filter(table.valueFields);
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
        ? changedValues(event, table, { before, after })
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
