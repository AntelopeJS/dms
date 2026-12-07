import { Logging } from "@antelopejs/interface-core/logging";
import {
  readRowsBeforeWrites,
  type WriteEvent,
  type WriteOperation,
} from "@antelopejs/interface-database";
import type {
  AuditAction,
  AuditEvent,
  AuditSource,
} from "@antelopejs/interface-dms/audit-trail";
import {
  observedValueTableOf,
  onOptedInTable,
  rowsById,
  withObservedValues,
} from "@antelopejs/interface-dms/base/table-view/internal/audit-outside-writes";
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
 * `user_invites`, `agent_action_settings`, `ai_exclusions`) and every table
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

/**
 * The events with the values of the table views that opted the table in with
 * `audit.outsideWrites`: the rows before the write, as the write hands them
 * over, and the rows read once the write is done. A table that did not opt in
 * and a write that names no row take no read. A failure to describe the table,
 * read its rows or build a value is logged once, and the events keep naming
 * their fields only.
 */
async function withObservedRowValues(
  write: WriteEvent,
  events: AuditEvent[],
): Promise<AuditEvent[]> {
  const { ids } = write;
  if (!ids) return events;
  try {
    const table = observedValueTableOf(write.schema, write.table);
    if (!table?.recordsValues) return events;
    const before = rowsById(write.before ?? []);
    const after =
      write.operation === "delete"
        ? undefined
        : await table.readRows(write.instance, ids);
    return events.map((event) =>
      withObservedValues(event, table, {
        before: before.get(event.recordId),
        after: after?.get(event.recordId),
      }),
    );
  } catch (error) {
    logFailure(
      `read the values of a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
    return events;
  }
}

async function recordEvents(
  principal: AuditPrincipal,
  write: WriteEvent,
  at: Date,
): Promise<void> {
  const source = await principal.auditSource();
  const events = observedEventsOf(write, source, at).filter(
    ({ tenantId }) => !isTenantBeingDeleted(tenantId),
  );
  if (events.length > 0) {
    await RecordAuditEvents(await withObservedRowValues(write, events));
  }
}

function currentStepPrincipal(): AuditPrincipal | undefined {
  const step = currentProcedureOrigin();
  return step && automationAuditPrincipal(step);
}

const pendingRecordings = new Set<Promise<void>>();

/**
 * Resolves once every recording the observer started has stored its events or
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
  const withdrawals: (() => void)[] = [];
  const stopListening = onOptedInTable((schema, table) => {
    withdrawals.push(readRowsBeforeWrites(schema, table));
  });
  return () => {
    stopListening();
    for (const withdraw of withdrawals.splice(0)) withdraw();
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
    const recording: Promise<void> = recordEvents(principal, write, new Date())
      .catch((error: unknown) => {
        logFailure(
          `record a ${write.operation} of ${write.table}`,
          error instanceof Error ? error : String(error),
        );
      })
      .finally(() => pendingRecordings.delete(recording));
    pendingRecordings.add(recording);
  } catch (error) {
    logFailure(
      `observe a ${write.operation} of ${write.table}`,
      error instanceof Error ? error : String(error),
    );
  }
}
