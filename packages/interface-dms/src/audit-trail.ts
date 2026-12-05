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

/**
 * One write of one record, as the audit trail stores it. `before` and `after`
 * hold values only for the fields a table view opted in through its `audit`
 * option, never for a secret, hashed or encrypted field; `changedFields`
 * always names every field the write changed.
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
  actor: AuditActor;
  origin: AuditOrigin;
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

/** Which events {@link ListAuditEvents} returns, newest first. */
export interface AuditEventQuery {
  tenantId: string;
  table?: AuditTextFilter;
  recordId?: AuditTextFilter;
  actorId?: AuditTextFilter;
  /** Inclusive lower bound on `at`. */
  from?: Date;
  /** Exclusive upper bound on `at`. */
  to?: Date;
  limit: number;
  offset?: number;
}

/** One page of audit events and how many events the query matches in all. */
export interface AuditEventPage {
  events: StoredAuditEvent[];
  total: number;
}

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
 * Records one write of one record in its tenant's audit trail. Table views
 * record their writes themselves: call it after a write a module makes
 * without one, once the write succeeded, and leave out the values of any
 * field that holds a secret.
 *
 * @throws Error when the event cannot be stored
 */
export const RecordAuditEvent =
  InterfaceFunction<(event: AuditEvent) => Promise<void>>();

/** Lists a tenant's audit events, newest first, narrowed by `query`. */
export const ListAuditEvents =
  InterfaceFunction<(query: AuditEventQuery) => Promise<AuditEventPage>>();
