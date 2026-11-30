import { Context, Get, type RequestContext } from "@antelopejs/interface-api";
import {
  type AuditEventQuery,
  ListAuditEvents,
  type StoredAuditEvent,
} from "@antelopejs/interface-dms/audit-trail";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  DefaultDisplays,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  pageRoutePath,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";

const TEXTS = "$page.settings.audit_log";
const AUDIT_LOG_PATH = "/settings/workspace/audit";
const EVENTS_URL = pageRoutePath(AUDIT_LOG_PATH, "/events");
const AUDIT_LOG_ORDER = 4;
const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const FILTER_VALUE = /^(?<mode>[a-z_]+):(?<value>.*)$/s;

/** One audit event as a row of the audit log. */
interface AuditLogRow {
  _id: string;
  at: string;
  table: string;
  recordId: string;
  action: string;
  changedFields: string;
  actorId: string;
  actor: string;
  actorKind: string;
  surface: string;
  client: string;
  ip: string;
}

function rowOf(event: StoredAuditEvent): AuditLogRow {
  return {
    _id: event.id,
    at: event.at.toISOString(),
    table: event.table,
    recordId: event.recordId,
    action: event.action,
    changedFields: event.changedFields.join(", "),
    actorId: event.actor.id,
    actor: event.actor.name,
    actorKind: event.actor.kind,
    surface: event.origin.surface,
    client: event.origin.client ?? "",
    ip: event.origin.ip ?? "",
  };
}

function filterOf(
  query: URLSearchParams,
  field: string,
): { mode: string; value: string } | undefined {
  const text = query.get(`filter_${field}`);
  const match = text === null ? null : FILTER_VALUE.exec(text);
  if (!match?.groups) return undefined;
  return { mode: match.groups.mode, value: match.groups.value };
}

function exactFilter(
  query: URLSearchParams,
  field: string,
): string | undefined {
  const filter = filterOf(query, field);
  return filter?.mode === "is" && filter.value ? filter.value : undefined;
}

function dateOf(text: string): Date | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const date = /^\d+$/.test(trimmed)
    ? new Date(Number(trimmed))
    : new Date(trimmed);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function dateRangeOf(
  query: URLSearchParams,
): Pick<AuditEventQuery, "from" | "to"> {
  const filter = filterOf(query, "at");
  if (!filter) return {};
  switch (filter.mode) {
    case "is_between": {
      const [from, to] = filter.value.split(",").map(dateOf);
      return { from, to };
    }
    case "greater_than":
    case "greater_than_or_equal_to":
      return { from: dateOf(filter.value) };
    case "less_than":
    case "less_than_or_equal_to":
      return { to: dateOf(filter.value) };
    default:
      return {};
  }
}

function boundedNumber(
  text: string | null,
  fallback: number,
  max: number,
): number {
  const value = Number(text);
  return Number.isInteger(value) && value >= 0
    ? Math.min(value, max)
    : fallback;
}

/** Settings > Workspace > Audit log: who changed which record, and when. Read only. */
@RegisterPage()
export class AuditLogSettingsController extends PageController("audit", {
  displayName: "$menu.audit_log",
  category: workspaceSettingsCategory,
  icon: "i-ph-clipboard-text",
  order: AUDIT_LOG_ORDER,
  description: "$page.settings.description.audit_log",
}) {
  static events = TableView.fromSource({
    caption: `${TEXTS}.caption`,
    fetchUrl: EVENTS_URL,
    capabilities: { paginate: true, filter: true },
    pageSize: PAGE_SIZE,
    columns: {
      at: {
        name: `${TEXTS}.columns.at`,
        type: new DefaultDataTypes.DateType(),
        filterable: true,
        order: 1,
      },
      actor: {
        name: `${TEXTS}.columns.actor`,
        type: new DefaultDataTypes.StringType(),
        order: 2,
      },
      actorKind: {
        name: `${TEXTS}.columns.actor_kind`,
        type: new DefaultDataTypes.StringType(),
        order: 3,
      },
      action: {
        name: `${TEXTS}.columns.action`,
        type: new DefaultDataTypes.StringType(),
        order: 4,
      },
      table: {
        name: `${TEXTS}.columns.table`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay(),
        filterable: true,
        order: 5,
      },
      recordId: {
        name: `${TEXTS}.columns.record`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay({ copy: true }),
        filterable: true,
        order: 6,
      },
      changedFields: {
        name: `${TEXTS}.columns.changed_fields`,
        type: new DefaultDataTypes.StringType(),
        cellWrap: true,
        order: 7,
      },
      surface: {
        name: `${TEXTS}.columns.surface`,
        type: new DefaultDataTypes.StringType(),
        order: 8,
      },
      client: {
        name: `${TEXTS}.columns.client`,
        type: new DefaultDataTypes.StringType(),
        isVisible: false,
        order: 9,
      },
      ip: {
        name: `${TEXTS}.columns.ip`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay(),
        isVisible: false,
        order: 10,
      },
      actorId: {
        name: `${TEXTS}.columns.actor_id`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay({ copy: true }),
        filterable: true,
        isVisible: false,
        order: 11,
      },
    },
  });

  /** One page of the tenant's audit events, newest first, as the table filters them. */
  @Get("/events")
  async listEvents(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(AuditLogSettingsController) _user: User,
  ): Promise<{ results: AuditLogRow[]; total: number }> {
    const query = ctx.url.searchParams;
    const page = await ListAuditEvents({
      tenantId: getRequestTenantId(ctx),
      table: exactFilter(query, "table"),
      recordId: exactFilter(query, "recordId"),
      actorId: exactFilter(query, "actorId"),
      ...dateRangeOf(query),
      offset: boundedNumber(query.get("offset"), 0, Number.MAX_SAFE_INTEGER),
      limit:
        boundedNumber(query.get("limit"), PAGE_SIZE, MAX_PAGE_SIZE) ||
        PAGE_SIZE,
    });
    return { results: page.events.map(rowOf), total: page.total };
  }
}
