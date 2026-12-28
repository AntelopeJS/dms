import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerCallback } from "@antelopejs/interface-data-api";
import type { Parameters as DataParameters } from "@antelopejs/interface-data-api/components";
import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { z } from "zod";
import {
  type AuditAction,
  type AuditEvent,
  type AuditPage,
  type AuditRecordLabel,
  RecordAuditEvents,
  type TableViewAuditOptions,
} from "../../../audit-trail";
import {
  agentClaimOf,
  agentOriginOf,
  originOf,
} from "../../../auth/internal/request-audit-source";
import { runRecordedByTableView } from "../../../internal/table-view-recording";
import { getRequestTenantId } from "../../../request-tenant";
import { fetchRowForGuard } from "../data-functions";
import { TableViewMeta } from "../meta";
import { DEFAULT_ROW_ID_FIELD } from "../options";
import {
  type AuditedFieldKinds,
  type AuditedRow,
  auditedFieldKindsOf,
  auditedRowOf,
  changedFieldsOf,
  recordFieldsOf,
  valueKindsOf,
  valuesOf,
} from "./audit-rows";
import { getAuthorizedRequestUser } from "./auth";
import { storedRowIdKey } from "./meta";
import { writingTableViewId, writingTableViewPage } from "./writer";

const SNAPSHOT_READS_AT_ONCE = 16;
const PATH_PARAMETER = ":";

/**
 * A row's primary key, a text or a number, read as a text.
 *
 * @internal
 */
export const ROW_ID = z.union([z.string(), z.number()]).transform(String);
const RECORD_LABEL: z.ZodType<AuditRecordLabel> = z.union([
  z.string(),
  z.number().transform(String),
  z.record(z.string(), z.string()),
]);
/**
 * The answer of a `new` route, as far as the audit trail reads it: the
 * created row's primary key, a text or a number.
 *
 * @internal
 */
export const CREATED_ROW = z.object({ _id: ROW_ID });

/** The controller a guarded route runs on, whose class carries the table view's metadata. */
type AuditedController = globalThis.Parameters<typeof fetchRowForGuard>[0] & {
  constructor: ConstructorParameters<typeof TableViewMeta>[0];
};

/**
 * What the audit trail reads of a table view's `audit` option to record a
 * table's values.
 *
 * @internal
 */
export interface AuditedValues {
  /** The field naming a row, when the table view records its values. */
  labelField?: string;
  fieldKinds: AuditedFieldKinds;
  /** Whether the table view opted any field's values in. */
  recordsValues: boolean;
  valueFields: (field: string) => boolean;
}

/** What a table view's write route needs to record one write. */
interface AuditedTable extends AuditedValues {
  table: string;
  /** The stored column of the table view's row id key, which a request names rows by. */
  idField: string;
  archiveField?: string;
  page?: AuditPage;
}

/** A guarded write as the audit trail records it, before the route runs. */
export interface AuditedWrite {
  /**
   * Runs the route, so the write observer leaves the writes it makes to the
   * table to the event this table view records.
   */
  run<T>(route: () => T): T;
  /**
   * Records the write once the route answered, `createdKey` the primary key
   * a `new` answered (read with {@link CREATED_ROW}); never throws.
   */
  written(createdKey: string | undefined): void;
}

/** A write this table view could not prepare to record: the write observer records it. */
const NOT_AUDITED: AuditedWrite = {
  run: (route) => route(),
  written: () => undefined,
};

function auditPageOf(meta: TableViewMeta): AuditPage | undefined {
  const info = writingTableViewPage(meta);
  if (!info) return undefined;
  const page: AuditPage = { title: info.displayName };
  if (!info.fullSlug.includes(PATH_PARAMETER)) page.path = info.fullSlug;
  const tableId = writingTableViewId(meta);
  if (tableId) page.tableId = tableId;
  return page;
}

/**
 * The values a controller class's table view records, and the table they
 * belong to, read from the class alone.
 *
 * @internal
 */
export function auditedValuesOf(
  controller: AuditedController["constructor"],
): AuditedValues & {
  table: string;
  archiveField?: string;
  meta: TableViewMeta;
  fields: NonNullable<TableViewAuditOptions["fields"]>;
} {
  const dataMeta = GetMetadata(controller, DataAPIMeta);
  const meta = GetMetadata(controller, TableViewMeta);
  const fieldKinds = auditedFieldKindsOf(
    dataMeta.tableClass,
    meta,
    (key) => dataMeta.fields[key]?.dbName || key,
  );
  const fields = meta.options.audit?.fields ?? "none";
  const listed = new Set(Array.isArray(fields) ? fields : []);
  const valueFields = (field: string) =>
    !fieldKinds.secrets.has(field) && (fields === "all" || listed.has(field));
  const { labelKey } = meta.options;
  return {
    table: dataMeta.tableName || dataMeta.target.name,
    archiveField: meta.archiveField,
    labelField: labelKey && valueFields(labelKey) ? labelKey : undefined,
    fieldKinds,
    recordsValues: fields === "all" || listed.size > 0,
    valueFields,
    meta,
    fields,
  };
}

function auditedTableOf(controller: AuditedController): AuditedTable {
  const {
    meta,
    fields: _fields,
    ...values
  } = auditedValuesOf(controller.constructor);
  return {
    ...values,
    idField: storedRowIdKey(controller),
    page: auditPageOf(meta),
  };
}

function recordLabelOf(
  row: AuditedRow | undefined,
  audited: Pick<AuditedValues, "labelField">,
): AuditRecordLabel | undefined {
  if (!row || audited.labelField === undefined) return undefined;
  const label = RECORD_LABEL.safeParse(row.get(audited.labelField)).data;
  return label === "" ? undefined : label;
}

/**
 * The event's `valueKinds` and `recordLabel`, for the fields it holds values
 * of.
 *
 * @internal
 */
export function annotated(
  event: AuditEvent,
  audited: AuditedValues,
  row: AuditedRow | undefined,
): AuditEvent {
  const described = { ...event };
  const fields = new Set([
    ...Object.keys(event.before ?? {}),
    ...Object.keys(event.after ?? {}),
    ...(audited.recordsValues
      ? event.changedFields.filter((field) =>
          audited.fieldKinds.secrets.has(field),
        )
      : []),
  ]);
  const valueKinds = valueKindsOf([...fields], audited.fieldKinds);
  if (valueKinds) described.valueKinds = valueKinds;
  const recordLabel = recordLabelOf(row, audited);
  if (recordLabel !== undefined) described.recordLabel = recordLabel;
  return described;
}

/** The event common to every record a request writes, without the record. */
type EventBase = Omit<
  AuditEvent,
  "recordId" | "changedFields" | "before" | "after"
>;

/** A write as the audit trail records it: the request, the table, the action and when it began. */
interface WriteContext {
  ctx: RequestContext;
  audited: AuditedTable;
  action: AuditAction;
  at: Date;
}

async function eventBaseOf({
  ctx,
  audited,
  action,
  at,
}: WriteContext): Promise<EventBase | undefined> {
  const user = getAuthorizedRequestUser(ctx);
  if (!user) return undefined;
  const agent = await agentClaimOf(ctx);
  const base: EventBase = {
    tenantId: getRequestTenantId(ctx),
    table: audited.table,
    action,
    actor: { kind: agent ? "agent" : "user", id: user._id, name: user.name },
    origin: agent ? agentOriginOf(agent) : await originOf(ctx),
    at,
  };
  if (audited.page) base.page = audited.page;
  return base;
}

async function readRow(
  controller: AuditedController,
  audited: AuditedTable,
  id: string,
  column: string,
): Promise<AuditedRow | undefined> {
  const row = await fetchRowForGuard(controller, id, column);
  return row ? auditedRowOf(row, audited.fieldKinds) : undefined;
}

function logFailure(what: string, error: Error | string): void {
  Logging.Error(`[dms] the audit trail could not ${what}: ${String(error)}`);
}

function recordInBackground(
  action: AuditAction,
  build: () => Promise<AuditEvent[]>,
): void {
  void (async () => {
    const events = await build();
    if (events.length > 0) await RecordAuditEvents(events);
  })().catch((error: unknown) => {
    logFailure(
      `record a ${action}`,
      error instanceof Error ? error : String(error),
    );
  });
}

function rowIdOf(
  row: AuditedRow | undefined,
  idField: string,
): string | undefined {
  return ROW_ID.safeParse(row?.get(idField)).data;
}

/** The row a write found under an id: none when the table holds none, `unread` when the read failed. */
type RowBefore = AuditedRow | undefined | "unread";

const readRowOf = (before: RowBefore): AuditedRow | undefined =>
  before === "unread" ? undefined : before;

async function rowBefore(
  controller: AuditedController,
  audited: AuditedTable,
  id: string,
): Promise<RowBefore> {
  try {
    return await readRow(controller, audited, id, audited.idField);
  } catch (error) {
    logFailure(
      "read the row before a write",
      error instanceof Error ? error : String(error),
    );
    return "unread";
  }
}

function rowWriteEvent(
  base: EventBase,
  audited: AuditedTable,
  rows: { before?: AuditedRow; after: AuditedRow; key: string },
): AuditEvent | undefined {
  const { before, after, key } = rows;
  const changedFields = changedFieldsOf(before, after);
  if (base.action === "update" && changedFields.length === 0) return undefined;
  const valueFields = changedFields.filter(audited.valueFields);
  const recordId = rowIdOf(after, audited.idField) ?? key;
  const event: AuditEvent = { ...base, recordId, changedFields };
  const beforeValues = before && valuesOf(before, valueFields);
  const afterValues = valuesOf(after, valueFields);
  if (beforeValues) event.before = beforeValues;
  if (afterValues) event.after = afterValues;
  return annotated(event, audited, after);
}

/**
 * A `new` or `edit` a table view's write route is about to run. An `edit`
 * reads the row before the write; both read it back once the route answered,
 * and record one event naming the fields that changed, dated when the write
 * began.
 *
 * @internal
 */
export async function beginAuditedRowWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "create" | "update",
  id: string | undefined,
): Promise<AuditedWrite> {
  const at = new Date();
  let audited: AuditedTable;
  try {
    audited = auditedTableOf(controller);
  } catch (error) {
    logFailure(
      `prepare a ${action}`,
      error instanceof Error ? error : String(error),
    );
    return NOT_AUDITED;
  }
  const before =
    action === "update" && id !== undefined
      ? await rowBefore(controller, audited, id)
      : undefined;
  if (before === "unread") return NOT_AUDITED;
  return {
    run: (route) => runRecordedByTableView(audited.table, route),
    written(createdKey) {
      recordInBackground(action, async () => {
        const base = await eventBaseOf({ ctx, audited, action, at });
        const key =
          action === "create"
            ? createdKey
            : rowIdOf(before, DEFAULT_ROW_ID_FIELD);
        if (!base || key === undefined) return [];
        const after = await readRow(
          controller,
          audited,
          key,
          DEFAULT_ROW_ID_FIELD,
        );
        if (!after) return [];
        const event = rowWriteEvent(base, audited, { before, after, key });
        return event ? [event] : [];
      });
    },
  };
}

/**
 * Whether a write handed this id changes a row: the table holds it, and an
 * archive or a restore finds its flag the other way. A row whose read failed
 * counts as changed, so its write is never left out of the trail.
 */
function changesRow(
  audited: AuditedTable,
  action: "delete" | "archive" | "restore",
  before: RowBefore,
): boolean {
  if (before === "unread") return true;
  if (!before) return false;
  if (action === "delete" || audited.archiveField === undefined) return true;
  const archived = before.get(audited.archiveField) === true;
  return archived !== (action === "archive");
}

/** The rows a write is about to change, by the id it was handed. */
async function snapshotsBefore(
  controller: AuditedController,
  audited: AuditedTable,
  action: "delete" | "archive" | "restore",
  ids: string[],
): Promise<Map<string, AuditedRow | undefined>> {
  const snapshots = new Map<string, AuditedRow | undefined>();
  for (let start = 0; start < ids.length; start += SNAPSHOT_READS_AT_ONCE) {
    const batch = ids.slice(start, start + SNAPSHOT_READS_AT_ONCE);
    const rows = await Promise.all(
      batch.map((id) => rowBefore(controller, audited, id)),
    );
    rows.forEach((row, index) => {
      if (changesRow(audited, action, row)) {
        snapshots.set(batch[index], readRowOf(row));
      }
    });
  }
  return snapshots;
}

/** What a `delete`, `archive` or `restore` hands the audit trail once it answered. */
interface RowsWrite extends WriteContext {
  action: "delete" | "archive" | "restore";
  /** The rows the write changes, by id: `undefined` for one that could not be read. */
  snapshots: Map<string, AuditedRow | undefined>;
}

/** The archive flag before and after an archive or a restore, when its values are recorded. */
function archiveValues(
  audited: AuditedTable,
  action: "archive" | "restore",
): Pick<AuditEvent, "before" | "after"> {
  const field = audited.archiveField;
  if (field === undefined || !audited.valueFields(field)) return {};
  const archived = action === "archive";
  return { before: { [field]: !archived }, after: { [field]: archived } };
}

/**
 * The values a deleted row had for every value field that is not null.
 *
 * @internal
 */
export function deletedValues(
  audited: Pick<AuditedValues, "valueFields">,
  snapshot: AuditedRow | undefined,
): Pick<AuditEvent, "before"> {
  if (!snapshot) return {};
  const fields = recordFieldsOf(snapshot).filter(
    (field) => audited.valueFields(field) && snapshot.get(field) !== null,
  );
  const before = valuesOf(snapshot, fields);
  return before ? { before } : {};
}

function rowsWriteEvents(base: EventBase, write: RowsWrite): AuditEvent[] {
  const { audited, action, snapshots } = write;
  const changedFields =
    action !== "delete" && audited.archiveField ? [audited.archiveField] : [];
  return [...snapshots].map(([id, snapshot]) => {
    const recordId = rowIdOf(snapshot, audited.idField) ?? id;
    const values =
      action === "delete"
        ? deletedValues(audited, snapshot)
        : archiveValues(audited, action);
    const event: AuditEvent = { ...base, recordId, changedFields, ...values };
    return annotated(event, audited, snapshot);
  });
}

function writtenRowIds(
  params: DataParameters.DeleteParameters | string[],
): string[] {
  if (Array.isArray(params)) return params;
  return Array.isArray(params.id) ? params.id : [params.id];
}

async function prepareRowsWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "delete" | "archive" | "restore",
  ids: string[],
): Promise<RowsWrite | undefined> {
  const at = new Date();
  try {
    const audited = auditedTableOf(controller);
    const snapshots = await snapshotsBefore(controller, audited, action, ids);
    return { ctx, audited, action, at, snapshots };
  } catch (error) {
    logFailure(
      `prepare a ${action}`,
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

/**
 * `baseRoute`, the write of a `delete`, `archive` or `restore`, recording one
 * event per row it changed once it answered, dated when the write began. It
 * reads the rows first: an id the table holds no row for, or a row already
 * archived or restored, records nothing. It sits below the row rules, so a row
 * they refused is never recorded. A delete records the opted-in values as
 * `before`.
 *
 * @internal
 */
export function withAuditedRows<
  P extends DataParameters.DeleteParameters | string[],
  O,
  R,
>(
  baseRoute: DataControllerCallback<O, R, [RequestContext, P]>,
  action: "delete" | "archive" | "restore",
): DataControllerCallback<O, R, [RequestContext, P]> {
  return {
    func: async function (
      this: AuditedController,
      ctx: RequestContext,
      params: P,
    ) {
      const write = await prepareRowsWrite(
        this,
        ctx,
        action,
        writtenRowIds(params),
      );
      const route = () => baseRoute.func.call(this, ctx, params);
      const result = await (write
        ? runRecordedByTableView(write.audited.table, route)
        : route());
      if (write) {
        recordInBackground(action, async () => {
          const base = await eventBaseOf(write);
          return base ? rowsWriteEvents(base, write) : [];
        });
      }
      return result;
    },
    args: baseRoute.args,
    method: baseRoute.method,
  };
}
