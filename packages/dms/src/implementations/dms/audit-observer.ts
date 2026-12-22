import { Logging } from "@antelopejs/interface-core/logging";
import {
  readRowsBeforeWrites,
  Schema,
  type WriteEvent,
  type WriteOperation,
} from "@antelopejs/interface-database";
import type {
  AuditAction,
  AuditEvent,
  AuditSource,
} from "@antelopejs/interface-dms/audit-trail";
import {
  type ObservedValueTable,
  observedValueTableOf,
  onOptedInTable,
  rowsById,
  withObservedValues,
} from "@antelopejs/interface-dms/base/table-view/internal/audit-outside-writes";
import {
  INTERNAL_RECORD,
  isRecordField,
  modifiedFieldsOf,
  type StoredRow,
} from "@antelopejs/interface-dms/base/table-view/internal/audit-rows";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import {
  SESSIONS_TABLE_NAME,
  USER_EXTERNAL_IDENTITIES_TABLE_NAME,
  USERS_TABLE_NAME,
} from "@antelopejs/interface-dms/auth/db";
import { tenantsTableName } from "@antelopejs/interface-dms/db";
import {
  exportJobsTableName,
  inviteResolutionsTableName,
} from "@antelopejs/interface-dms/db/internal/table-names";
import { tenantLifecycleTableName } from "@antelopejs/interface-dms/db/internal/tenantLifecycle.table";
import {
  type AuditPrincipal,
  automationAuditPrincipal,
  currentAuditPrincipal,
} from "@antelopejs/interface-dms/internal/audit-principal";
import { isExcludedFromAuditTrail } from "@antelopejs/interface-dms/internal/audit-trail-exclusion";
import { isRecordedByTableView } from "@antelopejs/interface-dms/internal/table-view-recording";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  agentConnectionsTableName,
  attachmentsTableName,
  auditEventsTableName,
  isTenantBeingDeleted,
  mcpActionProposalsTableName,
  memberAiCredentialsTableName,
  memberTokensTableName,
  oauthAuthorizationsTableName,
  oauthClientsTableName,
  setupTokenTableName,
  signInAttemptsTableName,
  systemStateTableName,
  userEmailChangesTableName,
  userKnownDevicesTableName,
  userNotificationPreferencesTableName,
  userNotificationsTableName,
} from "../../db";
import { currentProcedureOrigin } from "../../automation/automation-interface";
import { RecordAuditEvents } from "./audit-trail";

type DmsSchema = typeof CORE_SCHEMA_NAME | typeof TENANT_SCHEMA_NAME;

/**
 * The tables the DMS owns that the observer leaves out, by schema: its own
 * bookkeeping (sessions, tokens, throttles, jobs, the audit trail itself).
 * The tables that administer a workspace (`roles`, `tenant_members`,
 * `user_invites`, `ai_exclusions`) and every table
 * of a module are observed.
 */
const UNOBSERVED_TABLES = {
  [CORE_SCHEMA_NAME]: new Set([
    USERS_TABLE_NAME,
    SESSIONS_TABLE_NAME,
    USER_EXTERNAL_IDENTITIES_TABLE_NAME,
    tenantsTableName,
    agentConnectionsTableName,
    attachmentsTableName,
    memberAiCredentialsTableName,
    memberTokensTableName,
    oauthAuthorizationsTableName,
    oauthClientsTableName,
    setupTokenTableName,
    signInAttemptsTableName,
    systemStateTableName,
    userEmailChangesTableName,
    userKnownDevicesTableName,
    userNotificationPreferencesTableName,
    userNotificationsTableName,
  ]),
  [TENANT_SCHEMA_NAME]: new Set([
    auditEventsTableName,
    exportJobsTableName,
    inviteResolutionsTableName,
    mcpActionProposalsTableName,
    tenantLifecycleTableName,
  ]),
} satisfies Record<DmsSchema, ReadonlySet<string>>;

const UNOBSERVED_BY_SCHEMA = new Map<string, ReadonlySet<string>>(
  Object.entries(UNOBSERVED_TABLES),
);

const ACTIONS: Record<WriteOperation, AuditAction> = {
  insert: "create",
  upsert: "update",
  update: "update",
  replace: "update",
  delete: "delete",
};

/**
 * Whether the observer records the writes to `table` of `schema`: not a table
 * the DMS keeps for itself, nor one a module marked with `ExcludeFromAuditTrail`.
 */
export function isObservedTable(schema: string, table: string): boolean {
  return (
    !UNOBSERVED_BY_SCHEMA.get(schema)?.has(table) &&
    !isExcludedFromAuditTrail(schema, table)
  );
}

function tenantOf(write: WriteEvent, source: AuditSource): string {
  return write.schema === TENANT_SCHEMA_NAME && isString(write.instance)
    ? write.instance
    : source.tenantId;
}

/**
 * The events of one write: one per written row, and one with no row id for a
 * write that names none (a bulk or filter write). It names the fields the
 * write set and no value, and dates the event when the observer saw the write.
 */
export function observedEventsOf(
  write: WriteEvent,
  source: AuditSource,
  at: Date,
): AuditEvent[] {
  const tenantId = tenantOf(write, source);
  const action = ACTIONS[write.operation];
  const fields = write.operation === "delete" ? [] : (write.fields ?? []);
  return (write.ids ?? [""]).map((recordId) => ({
    tenantId,
    table: write.table,
    recordId,
    action,
    changedFields: [...fields],
    actor: source.actor,
    origin: source.origin,
    at,
  }));
}

function logFailure(what: string, error: Error | string): void {
  Logging.Error(
    `[dms] the audit trail could not ${what}: ${error instanceof Error ? error.message : error}`,
  );
}

/** The rows of a write to an opted-in table: as the write handed them over before it, and as read after it. */
interface WriteRows {
  table: ObservedValueTable;
  before: Map<string, StoredRow>;
  after?: Map<string, StoredRow>;
}

/**
 * The rows of a write to a table a table view opted in with
 * `audit.outsideWrites`. The read after the write is sent before this returns,
 * so a later write of the same call chain cannot land ahead of it. A table
 * that did not opt in and a write that names no row take no read. A failure to
 * describe the table or read its rows is logged, and the events keep naming
 * their fields only.
 */
async function rowsOfWrite(write: WriteEvent): Promise<WriteRows | undefined> {
  const { ids } = write;
  if (!ids) return undefined;
  try {
    const table = observedValueTableOf(write.schema, write.table);
    if (!table?.recordsValues) return undefined;
    const before = rowsById(write.before ?? []);
    const after =
      write.operation === "delete"
        ? undefined
        : await table.readRows(write.instance, ids);
    return { table, before, after };
  } catch (error) {
    logFailure(
      `read the values of a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

function withRowValues(
  write: WriteEvent,
  events: AuditEvent[],
  rows: WriteRows | undefined,
): AuditEvent[] {
  if (!rows) return events;
  try {
    return events.map((event) =>
      withObservedValues(event, rows.table, {
        before: rows.before.get(event.recordId),
        after: rows.after?.get(event.recordId),
      }),
    );
  } catch (error) {
    logFailure(
      `describe the values of a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
    return events;
  }
}

/**
 * The rows a model wrote to a table that did not opt in, read after the write:
 * a model names its modified fields under `_internal`, so the fields it set
 * are those the stored row holds there. The read is sent before this returns.
 * A write that names no row, a delete and a write with no `_internal` take no
 * read, and a failure is logged and leaves the events as the write named them.
 */
async function modelWrittenRows(
  write: WriteEvent,
): Promise<Map<string, StoredRow> | undefined> {
  const { ids } = write;
  if (!ids || write.operation === "delete") return undefined;
  if (!write.fields?.includes(INTERNAL_RECORD)) return undefined;
  try {
    const rows = await Schema.get(write.schema)
      ?.instance(write.instance)
      .table(write.table)
      .getAll([...ids])
      .run();
    return rows && rowsById(rows);
  } catch (error) {
    logFailure(
      `read the fields of a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

function withModifiedFields(
  events: AuditEvent[],
  rows: Map<string, StoredRow> | undefined,
): AuditEvent[] {
  if (!rows) return events;
  return events.map((event) => {
    const row = rows.get(event.recordId);
    if (!row || !event.changedFields.includes(INTERNAL_RECORD)) return event;
    const named = event.changedFields.filter(isRecordField);
    return {
      ...event,
      changedFields: [...new Set([...named, ...modifiedFieldsOf(row)])],
    };
  });
}

async function recordEvents(
  principal: AuditPrincipal,
  write: WriteEvent,
  at: Date,
): Promise<void> {
  const rows = rowsOfWrite(write);
  const modelRows = modelWrittenRows(write);
  const source = await principal.auditSource();
  const events = observedEventsOf(write, source, at).filter(
    ({ tenantId }) => !isTenantBeingDeleted(tenantId),
  );
  const optedIn = await rows;
  const recorded = optedIn
    ? withRowValues(write, events, optedIn)
    : withModifiedFields(events, await modelRows);
  if (recorded.length > 0) await RecordAuditEvents(recorded);
}

function currentStepPrincipal(): AuditPrincipal | undefined {
  const step = currentProcedureOrigin();
  return step && automationAuditPrincipal(step);
}

const pendingRecordings = new Set<Promise<void>>();

/**
 * Leaves `recording` to end in the background, so no request waits for the
 * event store to take its events. A failure is logged as what the trail could
 * not do: `what`.
 */
export function recordInBackground(
  what: string,
  recording: Promise<void>,
): void {
  const settled: Promise<void> = recording
    .catch((error: unknown) => {
      logFailure(what, error instanceof Error ? error : String(error));
    })
    .finally(() => pendingRecordings.delete(settled));
  pendingRecordings.add(settled);
}

/**
 * Resolves once every recording left in the background has stored its events or
 * logged why it could not. The module awaits it on `stop()`, after it
 * unregistered the observer, so no insert outlives the module's context.
 */
export async function settleObservedWrites(): Promise<void> {
  await Promise.allSettled(pendingRecordings);
}

/**
 * Asks the database to hand the observer, with each keyed update, replace or
 * delete, the rows as they were before it, for every table a table view opts
 * in with `audit.outsideWrites`: those opted in so far and each one opted in
 * later. Returns the function that withdraws every request.
 */
export function readRowsBeforeOptedInWrites(): () => void {
  const withdrawals = new Map<string, () => void>();
  const stopListening = onOptedInTable((schema, table) => {
    const key = JSON.stringify([schema, table]);
    if (!withdrawals.has(key)) {
      withdrawals.set(key, readRowsBeforeWrites(schema, table));
    }
  });
  return () => {
    stopListening();
    for (const withdraw of withdrawals.values()) withdraw();
    withdrawals.clear();
  };
}

/**
 * Records a write a query ran, for the member, agent, cron or automation step
 * whose call chain made it, unless a table view records it or the call chain
 * has none. A principal the chain bound wins; without one, a write inside a
 * dms-automation step is attributed to that step's procedure and run. It runs
 * inside the write and never fails it: the event is stored in the background,
 * and a failure to resolve or store it is logged.
 */
export function recordObservedWrite(write: WriteEvent): void {
  try {
    if (!isObservedTable(write.schema, write.table)) return;
    if (isRecordedByTableView(write.table)) return;
    const principal = currentAuditPrincipal() ?? currentStepPrincipal();
    if (!principal) return;
    recordInBackground(
      `record a ${write.operation} of ${write.table}`,
      recordEvents(principal, write, new Date()),
    );
  } catch (error) {
    logFailure(
      `observe a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
  }
}
