import { Context, Get, type RequestContext } from "@antelopejs/interface-api";
import {
  AUDIT_EVENT_COUNT_LIMIT,
  ListAuditEvents,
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
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { auditLogFiltersOf, NO_EVENTS } from "./audit-log-filters";
import {
  AUDIT_LOG_TEXTS,
  type AuditLogRow,
  auditLogRowOf,
} from "./audit-log-rows";

const TEXTS = AUDIT_LOG_TEXTS;
const AUDIT_LOG_PATH = "/settings/workspace/audit";
const EVENTS_URL = pageRoutePath(AUDIT_LOG_PATH, "/events");
const AUDIT_LOG_ORDER = 4;
export const AUDIT_LOG_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const CONTENT_LANGUAGE_HEADER = "x-content-language";
const DEFAULT_LANGUAGE = "en";

type Tone = NonNullable<
  DefaultDisplays.StatusPillDisplayOptions["tones"]
>[string];

export const AUDIT_ACTION_TONES = {
  create: "success",
  update: "info",
  delete: "error",
  archive: "warning",
  restore: "secondary",
  action: "primary",
} satisfies Record<string, Tone>;

export const AUDIT_OUTCOME_TONES = {
  declined: "warning",
  cancelled: "neutral",
  expired: "secondary",
  refused: "error",
  approved: "success",
} satisfies Record<string, Tone>;

export const AUDIT_DETAILS_ROW_ACTION = {
  label: `${TEXTS}.details.open`,
  icon: "i-ph-sidebar-simple",
  isDefault: true,
  isVisible: true,
  target: {
    type: "drawer" as const,
    direction: "right" as const,
    component: CustomComponent("DmsAuditEventDrawer"),
    title: `${TEXTS}.details.title`,
    rowTitle: "{recordTitle}",
  },
};

/** A badge column: each value labelled by its own i18n key, in its own tone. */
export function auditBadgeColumn(group: string, tones: Record<string, Tone>) {
  return {
    type: new DefaultDataTypes.SelectType({
      items: Object.keys(tones).map((value) => ({
        value,
        label: `${TEXTS}.${group}.${value}`,
      })),
    }),
    display: new DefaultDisplays.StatusPillDisplay({ tones }),
  };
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

/** One page of audit events for the request tenant, newest first. */
export async function listAuditEventsPage(
  ctx: RequestContext,
  filters: Omit<
    Parameters<typeof ListAuditEvents>[0],
    "tenantId" | "offset" | "limit"
  >,
): Promise<{ results: AuditLogRow[]; total: number }> {
  const query = ctx.url.searchParams;
  const page = await ListAuditEvents({
    tenantId: getRequestTenantId(ctx),
    ...filters,
    offset: boundedNumber(query.get("offset"), 0, AUDIT_EVENT_COUNT_LIMIT),
    limit:
      boundedNumber(query.get("limit"), AUDIT_LOG_PAGE_SIZE, MAX_PAGE_SIZE) ||
      AUDIT_LOG_PAGE_SIZE,
  });
  const header = ctx.rawRequest.headers[CONTENT_LANGUAGE_HEADER];
  const language = isString(header) ? header : DEFAULT_LANGUAGE;
  return {
    results: page.events.map((event) => auditLogRowOf(event, language)),
    total: page.total,
  };
}

/** Settings > Workspace > Audit log: who changed which record, and when. Read only. */
@RegisterPage()
export class AuditLogSettingsController extends PageController("audit", {
  displayName: "$menu.audit_log",
  category: workspaceSettingsCategory,
  icon: "i-ph-clipboard-text",
  order: AUDIT_LOG_ORDER,
  description: "$page.settings.description.audit_log",
  permission: { description: `${AUDIT_LOG_TEXTS}.permission_description` },
  noComponentPermissions: true,
}) {
  static events = TableView.fromSource({
    caption: `${TEXTS}.caption`,
    fetchUrl: EVENTS_URL,
    capabilities: { paginate: true, filter: true },
    pageSize: AUDIT_LOG_PAGE_SIZE,
    rowClick: "single",
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: "i-ph-clipboard-text",
      },
    },
    rowActions: {
      custom: [AUDIT_DETAILS_ROW_ACTION],
    },
    columns: {
      at: {
        name: `${TEXTS}.columns.at`,
        type: new DefaultDataTypes.DateType(),
        display: new DefaultDisplays.TwoLineDisplay({ primaryField: "when" }),
        filterable: true,
        size: 175,
        order: 1,
      },
      actor: {
        name: `${TEXTS}.columns.actor`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.TwoLineDisplay({
          primaryField: "actor",
          subField: "client",
        }),
        filterable: true,
        size: 130,
        order: 2,
      },
      actorKind: {
        name: `${TEXTS}.columns.actor_kind`,
        ...auditBadgeColumn("kind", {
          user: "neutral",
          agent: "info",
          system: "secondary",
        }),
        filterable: true,
        size: 110,
        order: 3,
      },
      action: {
        name: `${TEXTS}.columns.action`,
        ...auditBadgeColumn("action", AUDIT_ACTION_TONES),
        filterable: true,
        size: 120,
        order: 4,
      },
      outcome: {
        name: `${TEXTS}.columns.outcome`,
        ...auditBadgeColumn("outcome", AUDIT_OUTCOME_TONES),
        isVisible: false,
        order: 5,
      },
      actionId: {
        name: `${TEXTS}.columns.action_id`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay(),
        isVisible: false,
        order: 6,
      },
      changedFields: {
        name: `${TEXTS}.columns.changed_fields`,
        type: new DefaultDataTypes.StringType(),
        cellWrap: true,
        size: 125,
        order: 7,
      },
      table: {
        name: `${TEXTS}.columns.table`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.TwoLineDisplay({
          primaryField: "tableTitle",
          subField: "recordTitle",
        }),
        cellWrap: true,
        filterable: true,
        size: 145,
        order: 8,
      },
      recordId: {
        name: `${TEXTS}.columns.record`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay({ copy: true }),
        filterable: true,
        isVisible: false,
        order: 9,
      },
      surface: {
        name: `${TEXTS}.columns.surface`,
        ...auditBadgeColumn("surface", {
          dashboard: "neutral",
          mcp: "info",
          automation: "secondary",
          cron: "secondary",
        }),
        isVisible: false,
        order: 10,
      },
      client: {
        name: `${TEXTS}.columns.client`,
        type: new DefaultDataTypes.StringType(),
        isVisible: false,
        order: 11,
      },
      ip: {
        name: `${TEXTS}.columns.ip`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay(),
        isVisible: false,
        order: 12,
      },
      actorId: {
        name: `${TEXTS}.columns.actor_id`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.MonoDisplay({ copy: true }),
        filterable: true,
        isVisible: false,
        order: 13,
      },
    },
  });

  /** One page of the tenant's audit events, newest first, as the table filters them. */
  @Get("/events")
  async listEvents(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(AuditLogSettingsController) _user: User,
  ): Promise<{ results: AuditLogRow[]; total: number }> {
    const filters = auditLogFiltersOf(ctx.url.searchParams);
    if (filters === NO_EVENTS) return { results: [], total: 0 };
    return listAuditEventsPage(ctx, filters);
  }
}
