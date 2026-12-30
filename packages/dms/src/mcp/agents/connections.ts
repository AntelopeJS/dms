import { DefaultDisplays, TableView } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import type { TableViewSourceColumn } from "@antelopejs/interface-dms/base/table-view/source";
import { ButtonVariant } from "@antelopejs/interface-dms/base/types";
import { pageRoutePath } from "@antelopejs/interface-dms/page";

const TEXTS = "$page.settings.connected_agents";
/** The icon of an agent, on its page and its connections. */
export const AGENT_ICON = "i-ph-robot";
/** The route the Connections tab's table and its Revoke action call, under the page's own routes. */
export const CONNECTIONS_ROUTE = "/connections";
const DAY_MS = 24 * 60 * 60 * 1000;

const SCOPE_ITEMS = [
  { value: "read", label: `${TEXTS}.scope.read` },
  { value: "read-write", label: `${TEXTS}.scope.read_write` },
];

export function dateColumn(
  name: string,
  order: number,
  display: DefaultDisplays.RelativeDateDisplayOptions,
  { isVisible = true, size = 140 }: { isVisible?: boolean; size?: number } = {},
): TableViewSourceColumn {
  return {
    name,
    order,
    type: new DefaultDataTypes.DateType(),
    sortable: true,
    size,
    isVisible,
    display: new DefaultDisplays.RelativeDateDisplay(display),
  };
}

const COLUMNS = {
  clientName: {
    name: `${TEXTS}.column.client`,
    order: 1,
    type: new DefaultDataTypes.StringType(),
    sortable: true,
    size: 208,
    display: new DefaultDisplays.IdentityDisplay({
      icon: AGENT_ICON,
      subtitleField: "summary",
    }),
  },
  workspace: {
    name: `${TEXTS}.column.workspace`,
    order: 3,
    type: new DefaultDataTypes.StringType(),
    sortable: true,
    isVisible: false,
    size: 140,
  },
  scope: {
    name: `${TEXTS}.column.scope`,
    order: 4,
    type: new DefaultDataTypes.SelectType({ items: SCOPE_ITEMS }),
    sortable: true,
    size: 156,
    display: new DefaultDisplays.StatusPillDisplay({
      tones: { read: "neutral", "read-write": "warning" },
    }),
  },
  createdAt: dateColumn(
    `${TEXTS}.column.created`,
    5,
    { style: "day", tone: "dimmed" },
    { isVisible: false },
  ),
  lastUsedAt: dateColumn(`${TEXTS}.column.last_used`, 6, {}),
  expiresAt: dateColumn(
    `${TEXTS}.column.expires`,
    7,
    { soonWithinMs: DAY_MS },
    { size: 132 },
  ),
} satisfies Record<string, TableViewSourceColumn>;

/**
 * The Connections tab's table: the member's agent connections, in every
 * workspace, each with a Revoke button. `pagePath` is the page whose routes
 * answer it. The assistant's own short-lived tokens are no connection and are
 * not listed.
 */
export function connectionsTable(pagePath: string) {
  return TableView.fromSource({
    caption: `${TEXTS}.table.caption`,
    fetchUrl: pageRoutePath(pagePath, CONNECTIONS_ROUTE),
    labelKey: "clientName",
    searchPlaceholder: `${TEXTS}.search`,
    defaultSort: { field: "createdAt", desc: true },
    columns: COLUMNS,
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: AGENT_ICON,
      },
    },
    footer: { countLabel: `${TEXTS}.footer_count` },
    rowActions: {
      custom: [
        {
          label: `${TEXTS}.action.revoke`,
          icon: "i-ph-plug",
          isVisible: true,
          color: "error",
          variant: ButtonVariant.outline,
          target: {
            type: "api",
            url: pageRoutePath(pagePath, `${CONNECTIONS_ROUTE}/{{row._id}}`),
            method: "DELETE",
            successMessage: `${TEXTS}.action.revoke_success`,
          },
          confirm: {
            title: `${TEXTS}.action.revoke_confirm_title`,
            description: `${TEXTS}.action.revoke_confirm_description`,
            color: "error",
            icon: "i-ph-plug",
            confirmLabel: `${TEXTS}.action.revoke`,
          },
        },
      ],
    },
  }).meta({ name: `${TEXTS}.table.caption`, icon: AGENT_ICON });
}
