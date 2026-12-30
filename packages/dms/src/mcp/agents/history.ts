import type { RequestContext } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  DefaultDisplays,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  AUDIT_ACTION_TONES,
  AUDIT_DETAILS_ROW_ACTION,
  AUDIT_LOG_PAGE_SIZE,
  AUDIT_LOG_TEXTS,
  AUDIT_OUTCOME_TONES,
  auditBadgeColumn,
  type AuditLogRow,
  listAuditEventsPage,
} from "../../pages";

const TEXTS = "$page.settings.ai_agents.history";
const ICON = "i-ph-clock-counter-clockwise";
/** The route the History tab's table calls, under the page's own routes. */
export const HISTORY_ROUTE = "/history";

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
    pageSize: AUDIT_LOG_PAGE_SIZE,
    rowClick: "single",
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: ICON,
      },
    },
    rowActions: {
      custom: [AUDIT_DETAILS_ROW_ACTION],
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
        ...auditBadgeColumn("action", AUDIT_ACTION_TONES),
        size: 120,
        order: 3,
      },
      outcome: {
        name: `${AUDIT_LOG_TEXTS}.columns.outcome`,
        ...auditBadgeColumn("outcome", AUDIT_OUTCOME_TONES),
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

/** One page of what `user`'s agents did in the request workspace, newest first. */
export function listHistory(
  ctx: RequestContext,
  user: User,
): Promise<{ results: AuditLogRow[]; total: number }> {
  return listAuditEventsPage(ctx, {
    actorId: { mode: "is", value: String(user._id) },
    actorKind: { mode: "is", value: "agent" },
  });
}
