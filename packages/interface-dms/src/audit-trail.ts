import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import { GetMetadata, InterfaceFunction } from "@antelopejs/interface-core";
import { MakeClassDecorator } from "@antelopejs/interface-core/decorators";
import type { Table } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "./constants";
import { AuditTrailExclusionMeta } from "./internal/audit-trail-exclusion";
import {
  automationAuditPrincipal,
  currentAuditPrincipal,
  fixedAuditPrincipal,
} from "./internal/audit-principal";
import type { JsonValue } from "./json";

/**
 * What a write did to one record. `action` is not a write: it is a dashboard
 * action an agent proposed through `/dms/mcp`, or a business event a module
 * recorded with {@link recordBusinessEvent} (an invoice sent), and its event
 * names the action or the event in `actionId`. A custom row action that ran
 * records the route's own changes; one that did not run, of any kind, records
 * its `outcome` and changes nothing.
 */
export type AuditAction =
  | "create"
  | "update"
  | "delete"
  | "archive"
  | "restore"
  | "action";

/**
 * What happened to an agent's `action` before it ran, or without it running:
 * the member declined or cancelled it, it expired before the member answered,
 * the DMS refused it after the member confirmed, or the member approved it in
 * the dashboard (`approved`: the run that follows records its own writes).
 */
export type AuditOutcome =
  | "declined"
  | "cancelled"
  | "expired"
  | "refused"
  | "approved";

/**
 * Who made a write: a member through the dashboard (`user`), a member's agent
 * through `/dms/mcp` (`agent`), or the platform itself (`system`).
 */
export type AuditActorKind = "user" | "agent" | "system";

/** The member, agent or process an audit event is attributed to. */
export interface AuditActor {
  kind: AuditActorKind;
  /**
   * The member's user id, for their agent too. For `system`, the name of the
   * cron, the procedure id of the automation, or the id of a credential that
   * stands for no member (`VerifiedRequestIdentity.id`). `erased-member` once
   * the member's account is deleted.
   */
  id: string;
  /**
   * The name shown in the audit log, as it was when the write was made. For a
   * dms-automation step, the procedure's name, or its id when it has none. Empty
   * once the member's account is deleted.
   */
  name: string;
}

/** The way a write reached the DMS. */
export type AuditSurface = "dashboard" | "mcp" | "automation" | "cron";

/**
 * Where a write came from. Once the account of the member who made it is
 * deleted, only `surface` remains.
 */
export interface AuditOrigin {
  surface: AuditSurface;
  /**
   * The client address, resolved as the DMS resolves a session's address. The
   * DMS sets it for a `dashboard` write only.
   */
  ip?: string;
  /**
   * The `User-Agent` header of the request, cut at 512 characters. The DMS sets
   * it for a `dashboard` write only.
   */
  userAgent?: string;
  /**
   * The id of the request, for a module that records its own events. The DMS
   * never sets it. The export of the workspace's data contains it.
   */
  requestId?: string;
  /** The agent's client, for an `mcp` write. */
  client?: string;
  /** The member token an `mcp` write was made with. */
  tokenId?: string;
  /** The automation run, for an `automation` write. */
  runId?: string;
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
 * `date`, an ISO 8601 date; `day`, an ISO 8601 date to read in UTC, a day with
 * no time (a `DateType` column with `dayOnly`); `secret`, a field whose value
 * is never recorded (a secret, hashed or encrypted field, or one hidden from
 * AI).
 */
export type AuditValueKind = "localized" | "date" | "day" | "secret";

/** A record's name: a text, or texts by language for a `@Localized()` field. */
export type AuditRecordLabel = string | Record<string, string>;

/**
 * One write of one record, as the audit trail stores it. `before` and `after`
 * hold values only for the fields a table view opted in through its `audit`
 * option, never for a secret, hashed, encrypted or hidden-from-AI field;
 * `changedFields` names the fields the write changed, opted in or not. A `delete`
 * changes no field: its `before` holds the opted-in values the record had.
 * The writes made outside a table view hold values only when the table view of
 * their table sets `audit.outsideWrites`.
 */
export interface AuditEvent {
  /** The workspace whose audit trail stores the event. */
  tenantId: string;
  /**
   * The table the record lives in. For an `action` an agent proposed, the id of
   * the table view it was proposed on.
   */
  table: string;
  /**
   * The record's row id in that table. Empty when the write names no row, as a
   * bulk write by filter does, or when an agent's `action` is about none.
   */
  recordId: string;
  action: AuditAction;
  /** The action an `action` event names, as `list_actions` names it. */
  actionId?: string;
  /**
   * Set when the `action` did not run, or when the member approved it in the
   * dashboard before it ran; left out, the write was made.
   */
  outcome?: AuditOutcome;
  /**
   * The fields a `create` set or an `update` changed, and the archive field for
   * an `archive` or a `restore`. Empty for a `delete` and an `action`. An
   * update made outside a table view names the fields it sets, changed or not.
   * It names none when the database computes the values, unless the table view
   * sets `audit.outsideWrites`.
   */
  changedFields: string[];
  /**
   * Values before the write, by field. Absent for a `create`. A `delete` leaves
   * out the fields that held null.
   */
  before?: Record<string, JsonValue>;
  /** Values after the write, by field. Absent for a `delete`. */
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
  /** When the write was made; the DMS's own clock when the event left it out. */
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
  /** The actor's id. `erased-member` stands for every member whose account is deleted. */
  actorId?: AuditTextFilter;
  /** The actor's name, as the event recorded it. */
  actorName?: AuditTextFilter;
  actorKind?: AuditChoiceFilter<AuditActorKind>;
  action?: AuditChoiceFilter<AuditAction>;
  /** Inclusive lower bound on `at`. */
  from?: Date;
  /** Exclusive upper bound on `at`. */
  to?: Date;
  /** The most events to return. A value below 1 is refused. */
  limit: number;
  /**
   * How many matching events to skip, from the newest. None by default, and a
   * negative value is refused.
   */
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
 * `"none"`, the default. A secret, hashed or encrypted field, a field its
 * model declares `hiddenFromAi` and a column with `ai: false` never have their
 * value recorded, even when listed. A column protects the writes of its own
 * table view only, so declare a sensitive field `hiddenFromAi` on its model.
 */
export interface TableViewAuditOptions {
  fields?: string[] | "all" | "none";
  /**
   * Whether the writes made to the table outside a table view (a custom route,
   * a module's service, a cron, an automation step) also record the values of
   * `fields`, before and after the write. Each such write that names its rows
   * reads them once more, and an update or a replace twice. Off by default:
   * those writes name their fields only. It does nothing while `fields` is
   * `"none"`. With `fields: "all"`, such a write records the values of the
   * fields the table view has a column for, and no other.
   */
  outsideWrites?: boolean;
}

/**
 * Leaves a table's writes out of the audit trail: the DMS no longer records
 * the writes a member's request, a {@link runAsCron} run or an automation step
 * makes to it. Mark a table a module keeps for itself, such as a queue, a
 * cache or a counter, whose writes no member needs to review. A table class
 * derived from a marked one is left out too. The events a table view or a
 * {@link RecordAuditEvent} call records for the table are still recorded.
 *
 * @example
 * ```ts
 * @ExcludeFromAuditTrail()
 * @RegisterTable("sync_queue", TENANT_SCHEMA_NAME)
 * export class SyncQueueEntry extends Table {
 *   @Field("string") declare recordId: string;
 * }
 * ```
 */
export const ExcludeFromAuditTrail = MakeClassDecorator<[], typeof Table>(
  (target) => {
    GetMetadata(target, AuditTrailExclusionMeta).excluded = true;
  },
);

/**
 * Records one write of one record in its tenant's audit trail.
 *
 * The DMS records the writes of a table view's routes itself, with their
 * values when the table view opts them in, and records every other write a
 * member's request, a cron run with {@link runAsCron} or an automation step
 * run with {@link runAsAutomation} makes, naming the changed fields and no
 * value unless the table view of the table sets `audit.outsideWrites`, except
 * to a table marked with {@link ExcludeFromAuditTrail}. Call this for what the
 * DMS cannot see: the values of a write, or an event that is not a write (for
 * the latter, {@link recordBusinessEvent} fills in the actor, origin and
 * tenant). Read the actor and origin to use from
 * {@link currentAuditSource}. Call it once the write succeeded, and leave out
 * the values of any field that holds a secret: the DMS cannot tell which of
 * your fields do. A write you record here is also recorded by the DMS, so
 * record only what you add to it.
 *
 * @example
 * ```ts
 * const source = await currentAuditSource();
 * if (source) {
 *   await RecordAuditEvent({
 *     ...source,
 *     table: "invoices",
 *     recordId: invoice._id,
 *     action: "update",
 *     changedFields: ["status"],
 *     before: { status: "draft" },
 *     after: { status: "sent" },
 *   });
 * }
 * ```
 *
 * @throws Error when the event cannot be stored
 */
export const RecordAuditEvent =
  InterfaceFunction<(event: AuditEvent) => Promise<void>>();

/**
 * Records several writes at once, as {@link RecordAuditEvent} records one,
 * in one batch per tenant: for a module writing many records in one
 * go, such as an import or a bulk update.
 *
 * @throws Error when the events cannot be stored
 */
export const RecordAuditEvents =
  InterfaceFunction<(events: AuditEvent[]) => Promise<void>>();

/**
 * Lists a tenant's audit events, newest first, narrowed by `query`. An event
 * recorded a few seconds ago may be missing. It checks no permission and
 * answers for any `tenantId`: check the caller, and take the tenant from
 * `getRequestTenantId`.
 */
export const ListAuditEvents =
  InterfaceFunction<(query: AuditEventQuery) => Promise<AuditEventPage>>();

/**
 * Who the writes of a call chain are attributed to: the workspace they belong
 * to by default, the member, agent, cron or automation that made them, and
 * where the call came from.
 */
export interface AuditSource {
  /** The workspace of the request, or the default workspace for a cron or an automation step. */
  tenantId: string;
  actor: AuditActor;
  origin: AuditOrigin;
}

/**
 * An event of a record that is not a write, as {@link recordBusinessEvent}
 * records it.
 */
export interface BusinessAuditEvent {
  /** The table the record lives in. */
  table: string;
  /** The record's row id in that table. */
  recordId: string;
  /** What happened, as the audit log names it: `invoice-sent`. */
  name: string;
  /** The record's name in the audit log. Without it, the event is recorded with none. */
  recordLabel?: AuditRecordLabel;
  /** The workspace of the record; the source's when left out. */
  tenantId?: string;
}

/**
 * The audit source of the dms-automation step whose call chain runs now, or
 * undefined outside a step and when the project does not install
 * dms-automation. {@link currentAuditSource} falls back to it when no
 * principal is bound.
 *
 * @internal
 */
export const CurrentAutomationStepSource =
  InterfaceFunction<() => Promise<AuditSource | undefined>>();

/**
 * The audit source of the call chain running now: the member or agent of the
 * request the chain serves, or the cron or automation step it runs for. A
 * bound principal wins; without one, a dms-automation step answers its
 * procedure and run. Undefined outside such a chain, such as in a timer started at boot.
 *
 * A request is bound to a member once a DMS guard or auth decorator in the
 * route's parameters verified it (`AuthUser`, `AuthTenantMember`, ...); the
 * source follows the chain through every `await` below that point. A
 * credential the route checks in its body (`authenticateTenantRequest`,
 * `authenticateRequestUser`) binds the request after the route started: the
 * writes that follow have no source unless the rest of the route runs under
 * `runWithRequestPrincipal(ctx.principal, ...)` from
 * `@antelopejs/interface-api`.
 *
 * @example
 * ```ts
 * const source = await currentAuditSource();
 * if (source) {
 *   await RecordAuditEvent({
 *     ...source,
 *     table: "invoices",
 *     recordId: invoice._id,
 *     action: "update",
 *     changedFields: ["status"],
 *     before: { status: "draft" },
 *     after: { status: "sent" },
 *   });
 * }
 * ```
 */
export async function currentAuditSource(): Promise<AuditSource | undefined> {
  const principal = currentAuditPrincipal();
  if (principal) return principal.auditSource();
  return CurrentAutomationStepSource();
}

/**
 * Runs `work` as the cron `name`. Every write it makes is recorded with
 * `{ kind: "system", id: name, name }` as the actor and `{ surface: "cron" }`
 * as the origin, under the workspace the write names, or the default one when
 * it names none.
 *
 * @example
 * ```ts
 * cron.schedule("0 3 * * *", () => {
 *   void runAsCron("close-expired-invoices", closeExpiredInvoices);
 * });
 * ```
 */
export function runAsCron<T>(name: string, work: () => T): T {
  return runWithRequestPrincipal(
    fixedAuditPrincipal({
      tenantId: DEFAULT_TENANT_ID,
      actor: { kind: "system", id: name, name },
      origin: { surface: "cron" },
    }),
    work,
  );
}

/**
 * Runs `work` as a step of the automation procedure `step.procedureId`. Every
 * write it makes is recorded with `{ kind: "system", id: procedureId, name:
 * procedureId }` as the actor and `{ surface: "automation", runId }` as the
 * origin, under the workspace the write names, or the default one when it
 * names none. A write inside a dms-automation step is recorded so without it.
 *
 * @example
 * ```ts
 * await runAsAutomation({ procedureId: "onboard", runId }, () =>
 *   createWelcomeTask(memberId),
 * );
 * ```
 */
export function runAsAutomation<T>(
  step: { procedureId: string; runId: string },
  work: () => T,
): T {
  return runWithRequestPrincipal(automationAuditPrincipal(step), work);
}

/**
 * Records an event of a record that is not a write, such as an invoice sent
 * or a contract signed, as an `action` event named by `name`, with the actor,
 * origin and workspace of {@link currentAuditSource}.
 *
 * @example
 * ```ts
 * await sendInvoice(invoice);
 * await recordBusinessEvent({
 *   table: "invoices",
 *   recordId: invoice._id,
 *   name: "invoice-sent",
 * });
 * ```
 *
 * @throws Error when no member, cron or automation step is running this call
 * chain, or when the event cannot be stored
 */
export async function recordBusinessEvent(
  event: BusinessAuditEvent,
): Promise<void> {
  const source = await currentAuditSource();
  if (!source) {
    throw new Error(
      `Cannot record the business event "${event.name}": no member, cron or automation step runs this call. Call it below an authenticated route, in runAsCron or in runAsAutomation.`,
    );
  }
  const recorded: AuditEvent = {
    tenantId: event.tenantId ?? source.tenantId,
    table: event.table,
    recordId: event.recordId,
    action: "action",
    actionId: event.name,
    changedFields: [],
    actor: source.actor,
    origin: source.origin,
  };
  if (event.recordLabel !== undefined) recorded.recordLabel = event.recordLabel;
  await RecordAuditEvent(recorded);
}
