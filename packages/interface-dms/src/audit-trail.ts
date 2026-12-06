import { InterfaceFunction } from "@antelopejs/interface-core";
import type { JsonValue } from "./json";

/**
 * What a write did to one record. `action` is a dashboard action an agent
 * proposed through `/dms/mcp`: its event names the action in `actionId`. A
 * custom row action that ran records the route's own changes; one that did not
 * run, of any kind, records its `outcome` and changes nothing.
 */
export type AuditAction =
  | "create"
  | "update"
  | "delete"
  | "archive"
  | "restore"
  | "action";

/**
 * How an agent's `action` ended without running: the member declined or
 * cancelled it, it expired before the member answered, or the DMS refused it
 * after the member confirmed.
 */
export type AuditOutcome = "declined" | "cancelled" | "expired" | "refused";

/**
 * Who made a write: a member through the dashboard (`user`), a member's agent
 * through `/dms/mcp` (`agent`), or the platform itself (`system`).
 */
export type AuditActorKind = "user" | "agent" | "system";

/** The member, agent or process an audit event is attributed to. */
export interface AuditActor {
  kind: AuditActorKind;
  /** The member's user id, or the name of the cron or automation for `system`. */
  id: string;
  /** The name shown in the audit log, as it was when the write was made. */
  name: string;
}

/** The way a write reached the DMS. */
export type AuditSurface = "dashboard" | "mcp" | "automation" | "cron";

/** Where a write came from. */
export interface AuditOrigin {
  surface: AuditSurface;
  /** The client address, resolved as the DMS resolves a session's address. */
  ip?: string;
  userAgent?: string;
  requestId?: string;
  /** The agent's client, for an `mcp` write. */
  client?: string;
  /** The member token an `mcp` write was made with. */
  tokenId?: string;
}

/** The page whose table view made a write, as it was named then. */
export interface AuditPage {
  /** The page's `displayName`: a text, or an i18n key with `$`. */
  title: string;
  /** The page's path in the dashboard, such as `/contacts`; left out for a page whose path takes parameters. */
  path?: string;
  /** The key the table view is mounted under in the page: the URL addresses its open record as `?<tableId>.record=`. */
  tableId?: string;
}

/**
 * How the audit log writes a field's recorded value: `localized`, texts by
 * language (`{ en: "Draft", fr: "Brouillon" }`, a `@Localized()` field);
 * `date`, an ISO 8601 date; `secret`, a field whose value is never recorded.
 */
export type AuditValueKind = "localized" | "date" | "secret";

/** A record's name: a text, or texts by language for a `@Localized()` field. */
export type AuditRecordLabel = string | Record<string, string>;

/**
 * One write of one record, as the audit trail stores it. `before` and `after`
 * hold values only for the fields a table view opted in through its `audit`
 * option, never for a secret, hashed or encrypted field; `changedFields`
 * always names every field the write changed. A `delete` changes no field:
 * its `before` holds the opted-in values the record had.
 */
export interface AuditEvent {
  tenantId: string;
  /** The table the record lives in. */
  table: string;
  /** The record's row id in that table. */
  recordId: string;
  action: AuditAction;
  /** The action an `action` event names, as `list_actions` names it. */
  actionId?: string;
  /** Set when the `action` did not run; left out, the write was made. */
  outcome?: AuditOutcome;
  changedFields: string[];
  before?: Record<string, JsonValue>;
  after?: Record<string, JsonValue>;
  /** How to write the values of the fields that are not plain values, by field. */
  valueKinds?: Record<string, AuditValueKind>;
  /**
   * The record's name, the value of the table view's `labelKey` field, when
   * the table view records that field's values.
   */
  recordLabel?: AuditRecordLabel;
  actor: AuditActor;
  origin: AuditOrigin;
  /** The page whose table view made the write, when one did. */
  page?: AuditPage;
  /** When the write was made; the DMS stamps its own clock when it is left out. */
  at?: Date;
}

/** An audit event as the audit trail returns it. */
export interface StoredAuditEvent extends AuditEvent {
  id: string;
  at: Date;
}

/** How a text field of an event is matched: by itself, a value is matched exactly. */
export type AuditTextFilter =
  | string
  | {
      /** `contains` and `not_contains` ignore case. */
      mode: "is" | "is_not" | "contains" | "not_contains";
      value: string;
    };

/** How a field of an event with a fixed set of values is matched. */
export interface AuditChoiceFilter<T extends string> {
  mode: "is" | "is_not";
  value: T;
}

/** Which events {@link ListAuditEvents} returns, newest first. */
export interface AuditEventQuery {
  tenantId: string;
  table?: AuditTextFilter;
  recordId?: AuditTextFilter;
  actorId?: AuditTextFilter;
  /** The actor's name, as the event recorded it. */
  actorName?: AuditTextFilter;
  actorKind?: AuditChoiceFilter<AuditActorKind>;
  action?: AuditChoiceFilter<AuditAction>;
  /** Inclusive lower bound on `at`. */
  from?: Date;
  /** Exclusive upper bound on `at`. */
  to?: Date;
  limit: number;
  offset?: number;
}

/**
 * One page of audit events and how many events the query matches, counted up
 * to {@link AUDIT_EVENT_COUNT_LIMIT}.
 */
export interface AuditEventPage {
  events: StoredAuditEvent[];
  /** How many events the query matches, at most {@link AUDIT_EVENT_COUNT_LIMIT}. */
  total: number;
  /** More events match than `total` counts. */
  totalCapped: boolean;
}

/** The most events {@link ListAuditEvents} counts for a query's `total`. */
export const AUDIT_EVENT_COUNT_LIMIT = 10_000;

/**
 * How a table view records its writes in the audit trail. Every write records
 * the names of the fields it changed; `fields` adds their values before and
 * after the write: the fields listed, every field with `"all"`, or none with
 * `"none"`, the default. A secret, hashed or encrypted field never has its
 * value recorded, even when listed.
 */
export interface TableViewAuditOptions {
  fields?: string[] | "all" | "none";
}

/**
 * Records one write of one record in its tenant's audit trail.
 *
 * The routes of a table view (`new`, `edit`, `delete`, `archive`,
 * `restore`) record their writes themselves. Call it for every other write a
 * module makes that a member should find in the audit log: a custom route or
 * row action that writes a record, a cron, an automation, or a business event
 * on a record that is not a field write, such as an invoice sent. Call it once
 * the write succeeded, with the member as the actor when one asked for it,
 * and leave out the values of any field that holds a secret: the DMS cannot
 * tell which of your fields do.
 *
 * @example
 * ```ts
 * await RecordAuditEvent({
 *   tenantId,
 *   table: "invoices",
 *   recordId: invoice._id,
 *   action: "update",
 *   changedFields: ["status"],
 *   before: { status: "draft" },
 *   after: { status: "sent" },
 *   actor: { kind: "user", id: user._id, name: user.name },
 *   origin: { surface: "dashboard" },
 * });
 * ```
 *
 * @throws Error when the event cannot be stored
 */
export const RecordAuditEvent =
  InterfaceFunction<(event: AuditEvent) => Promise<void>>();

/**
 * Records several writes at once, as {@link RecordAuditEvent} records one,
 * in one database write per tenant: for a module writing many records in one
 * go, such as an import or a bulk update.
 *
 * @throws Error when the events cannot be stored
 */
export const RecordAuditEvents =
  InterfaceFunction<(events: AuditEvent[]) => Promise<void>>();

/** Lists a tenant's audit events, newest first, narrowed by `query`. */
export const ListAuditEvents =
  InterfaceFunction<(query: AuditEventQuery) => Promise<AuditEventPage>>();

/** Who the writes of a call chain are attributed to. */
export interface AuditSource {
  tenantId: string;
  actor: AuditActor;
  origin: AuditOrigin;
}

/** The audit source of the call chain running now; undefined outside one. */
export function currentAuditSource(): Promise<AuditSource | undefined> {
  return Promise.resolve(undefined);
}

/** Runs `work` as the cron `name`. */
export function runAsCron<T>(_name: string, work: () => T): T {
  return work();
}

/** Runs `work` as the step of an automation. */
export function runAsAutomation<T>(
  _step: { procedureId: string; runId: string },
  work: () => T,
): T {
  return work();
}

/** Records a business event of a record. */
export function recordBusinessEvent(_event: {
  table: string;
  recordId: string;
  name: string;
  recordLabel?: AuditRecordLabel;
  tenantId?: string;
}): Promise<void> {
  return Promise.reject(new Error("not implemented"));
}
