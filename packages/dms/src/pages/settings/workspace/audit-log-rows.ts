import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import type { ComposedText } from "@antelopejs/interface-dms/base/types/composed-text";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { ERASED_AUDIT_ACTOR_ID } from "../../../db/models";

/** The i18n keys of the audit log, under `page.settings.audit_log`. */
export const AUDIT_LOG_TEXTS = "$page.settings.audit_log";

/** One changed field of an event, with its values when the table view recorded them. */
export interface AuditLogChange {
  field: string;
  before?: JsonValue;
  after?: JsonValue;
}

/** One audit event as a row of the audit log. */
export interface AuditLogRow {
  _id: string;
  at: string;
  /** `at` as a date and a time, in the reader's language. */
  when: ComposedText;
  table: string;
  /** The title of the page that made the write, else the table's name. */
  tableTitle: string;
  recordId: string;
  /** Where the record is shown, when the page that wrote it is known. */
  recordUrl: string;
  action: string;
  /** The dashboard action an agent's `action` event names, else empty. */
  actionId: string;
  /** How an agent's `action` ended without running, else empty. */
  outcome: string;
  changedFields: string;
  changes: AuditLogChange[];
  /** Whether the event recorded any value, before or after. */
  hasValues: boolean;
  actorId: string;
  /** The actor's name, or an i18n key for a member erased since. */
  actor: string;
  actorKind: string;
  surface: string;
  client: string;
  ip: string;
}

function changesOf(event: StoredAuditEvent): AuditLogChange[] {
  const before = new Map(Object.entries(event.before ?? {}));
  const after = new Map(Object.entries(event.after ?? {}));
  const fields =
    event.changedFields.length > 0
      ? event.changedFields
      : [...new Set([...before.keys(), ...after.keys()])];
  return fields.map((field) => {
    const change: AuditLogChange = { field };
    if (before.has(field)) change.before = before.get(field) ?? null;
    if (after.has(field)) change.after = after.get(field) ?? null;
    return change;
  });
}

function recordUrlOf(event: StoredAuditEvent): string {
  const path = event.page?.path;
  if (path === undefined || event.action === "delete") return "";
  const query = new URLSearchParams({ record: event.recordId });
  return `/${path.replace(/^\/+/, "")}?${query.toString()}`;
}

function actorOf(event: StoredAuditEvent): string {
  return event.actor.id === ERASED_AUDIT_ACTOR_ID
    ? `${AUDIT_LOG_TEXTS}.erased_member`
    : event.actor.name;
}

/** The audit log's row for `event`. */
export function auditLogRowOf(event: StoredAuditEvent): AuditLogRow {
  const at = event.at.toISOString();
  return {
    _id: event.id,
    at,
    when: {
      key: `${AUDIT_LOG_TEXTS}.when`,
      params: { at: { type: "datetime", value: at } },
    },
    table: event.table,
    tableTitle: event.page?.title ?? event.table,
    recordId: event.recordId,
    recordUrl: recordUrlOf(event),
    action: event.action,
    actionId: event.actionId ?? "",
    outcome: event.outcome ?? "",
    changedFields: event.changedFields.join(", "),
    changes: changesOf(event),
    hasValues: event.before !== undefined || event.after !== undefined,
    actorId: event.actor.id,
    actor: actorOf(event),
    actorKind: event.actor.kind,
    surface: event.origin.surface,
    client: event.origin.client ?? "",
    ip: event.origin.ip ?? "",
  };
}
