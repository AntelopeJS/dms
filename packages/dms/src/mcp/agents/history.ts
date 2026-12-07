import type { RequestContext } from "@antelopejs/interface-api";
import {
  AUDIT_EVENT_COUNT_LIMIT,
  ListAuditEvents,
} from "@antelopejs/interface-dms/audit-trail";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  DefaultDisplays,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  AUDIT_LOG_TEXTS,
  type AuditLogRow,
  auditLogRowOf,
} from "../../pages/settings/workspace/audit-log-rows";

const TEXTS = "$page.settings.ai_agents.history";
const ICON = "i-ph-clock-counter-clockwise";
/** The route the History tab's table calls, under the page's own routes. */
export const HISTORY_ROUTE = "/history";
const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const CONTENT_LANGUAGE_HEADER = "x-content-language";
const DEFAULT_LANGUAGE = "en";

type Tone = NonNullable<
  DefaultDisplays.StatusPillDisplayOptions["tones"]
>[string];

function badgeColumn(group: string, tones: Record<string, Tone>) {
  return {
    type: new DefaultDataTypes.SelectType({
      items: Object.keys(tones).map((value) => ({
        value,
        label: `${AUDIT_LOG_TEXTS}.${group}.${value}`,
      })),
    }),
    display: new DefaultDisplays.StatusPillDisplay({ tones }),
  };
}

/**
 * The History tab's table: what the member's agents did in the request
 * workspace, newest first, as the audit trail recorded it (each write, and
 * each action that ended without running). `pagePath` is the page whose
 * routes answer it.
 */
export function historyTable(pagePath: string) {
  return TableView.fromSource({
    caption: `${TEXTS}.caption`,
    fetchUrl: pageRoutePath(pagePath, HISTORY_ROUTE),
    capabilities: { paginate: true },
    pageSize: PAGE_SIZE,
    rowClick: "single",
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: ICON,
      },
    },
    rowActions: {
      custom: [
        {
          label: `${AUDIT_LOG_TEXTS}.details.open`,
          icon: "i-ph-sidebar-simple",
          isDefault: true,
          isVisible: true,
          target: {
            type: "drawer",
            direction: "right",
            component: CustomComponent("DmsAuditEventDrawer"),
            title: `${AUDIT_LOG_TEXTS}.details.title`,
            rowTitle: "{recordTitle}",
          },
        },
      ],
    },
    columns: {
      at: {
        name: `${AUDIT_LOG_TEXTS}.columns.at`,
        type: new DefaultDataTypes.DateType(),
        display: new DefaultDisplays.TwoLineDisplay({ primaryField: "when" }),
        size: 175,
        order: 1,
      },
      client: {
        name: `${TEXTS}.column.agent`,
        type: new DefaultDataTypes.StringType(),
        size: 140,
        order: 2,
      },
      action: {
        name: `${AUDIT_LOG_TEXTS}.columns.action`,
        ...badgeColumn("action", {
          create: "success",
          update: "info",
          delete: "error",
          archive: "warning",
          restore: "secondary",
          action: "primary",
        }),
        size: 120,
        order: 3,
      },
      outcome: {
        name: `${AUDIT_LOG_TEXTS}.columns.outcome`,
        ...badgeColumn("outcome", {
          declined: "warning",
          cancelled: "neutral",
          expired: "secondary",
          refused: "error",
          approved: "success",
        }),
        size: 110,
        order: 4,
      },
      table: {
        name: `${AUDIT_LOG_TEXTS}.columns.table`,
        type: new DefaultDataTypes.StringType(),
        display: new DefaultDisplays.TwoLineDisplay({
          primaryField: "tableTitle",
          subField: "recordTitle",
        }),
        cellWrap: true,
        size: 180,
        order: 5,
      },
      changedFields: {
        name: `${AUDIT_LOG_TEXTS}.columns.changed_fields`,
        type: new DefaultDataTypes.StringType(),
        cellWrap: true,
        size: 160,
        order: 6,
      },
    },
  }).meta({ name: `${TEXTS}.caption`, icon: ICON });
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

/** One page of what `user`'s agents did in the request workspace, newest first. */
export async function listHistory(
  ctx: RequestContext,
  user: User,
): Promise<{ results: AuditLogRow[]; total: number }> {
  const query = ctx.url.searchParams;
  const page = await ListAuditEvents({
    tenantId: getRequestTenantId(ctx),
    actorId: { mode: "is", value: String(user._id) },
    actorKind: { mode: "is", value: "agent" },
    offset: boundedNumber(query.get("offset"), 0, AUDIT_EVENT_COUNT_LIMIT),
    limit:
      boundedNumber(query.get("limit"), PAGE_SIZE, MAX_PAGE_SIZE) || PAGE_SIZE,
  });
  const header = ctx.rawRequest.headers[CONTENT_LANGUAGE_HEADER];
  const language = isString(header) ? header : DEFAULT_LANGUAGE;
  return {
    results: page.events.map((event) => auditLogRowOf(event, language)),
    total: page.total,
  };
}
