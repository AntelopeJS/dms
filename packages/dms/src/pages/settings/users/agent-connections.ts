import {
  Context,
  Delete,
  Get,
  JSONBody,
  Parameter,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assertValidation } from "@antelopejs/interface-api-util";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDisplays, TableView } from "@antelopejs/interface-dms/base";
import type { TableViewSourceColumn } from "@antelopejs/interface-dms/base/table-view/source";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { ButtonVariant } from "@antelopejs/interface-dms/base/types";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  accountSettingsCategory,
  PageController,
  pageRoutePath,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { z } from "zod";
import {
  approveConsent,
  denyConsent,
  loadConsentRequest,
} from "../../../implementations/dms-auth/services";
import {
  listMemberConnections,
  listWorkspaceConnections,
  revokeMemberConnection,
  revokeWorkspaceConnection,
} from "./agent-connections-store";

const CONNECTED_AGENTS_SLUG = "connected-agents";
const WORKSPACE_AGENTS_SLUG = "agent-connections";
const CONNECTED_AGENTS_PATH = `/settings/user/${CONNECTED_AGENTS_SLUG}`;
const WORKSPACE_AGENTS_PATH = `/settings/workspace/${WORKSPACE_AGENTS_SLUG}`;
const CONNECTIONS_ROUTE = "/connections";
const WORKSPACE_AGENTS_PERMISSION_ID = "settings.workspace.agent-connections";
const AGENT_ICON = "i-ph-robot";
const DAY_MS = 24 * 60 * 60 * 1000;
const CONNECTED_AGENTS_ORDER = 5;
const WORKSPACE_AGENTS_ORDER = 6;

const ApprovalSchema = z.object({
  tenantId: z.string().trim().min(1),
  scope: z.enum(["read", "read-write"]),
});

const SCOPE_ITEMS = [
  { value: "read", label: "$page.settings.connected_agents.scope.read" },
  {
    value: "read-write",
    label: "$page.settings.connected_agents.scope.read_write",
  },
];

function dateColumn(
  name: string,
  order: number,
  display: DefaultDisplays.RelativeDateDisplayOptions,
  isVisible = true,
): TableViewSourceColumn {
  return {
    name,
    order,
    type: new DefaultDataTypes.DateType(),
    sortable: true,
    size: 140,
    isVisible,
    display: new DefaultDisplays.RelativeDateDisplay(display),
  };
}

/** The columns both Connected agents tables show. */
const CONNECTION_COLUMNS = {
  clientName: {
    name: "$page.settings.connected_agents.column.client",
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
    name: "$page.settings.connected_agents.column.workspace",
    order: 3,
    type: new DefaultDataTypes.StringType(),
    sortable: true,
    isVisible: false,
    size: 140,
  },
  scope: {
    name: "$page.settings.connected_agents.column.scope",
    order: 4,
    type: new DefaultDataTypes.SelectType({ items: SCOPE_ITEMS }),
    sortable: true,
    size: 156,
    display: new DefaultDisplays.StatusPillDisplay({
      tones: { read: "neutral", "read-write": "warning" },
    }),
  },
  createdAt: dateColumn(
    "$page.settings.connected_agents.column.created",
    5,
    { style: "day", tone: "dimmed" },
    false,
  ),
  lastUsedAt: dateColumn(
    "$page.settings.connected_agents.column.last_used",
    6,
    {},
  ),
  expiresAt: {
    ...dateColumn("$page.settings.connected_agents.column.expires", 7, {
      soonWithinMs: DAY_MS,
    }),
    size: 132,
  },
} satisfies Record<string, TableViewSourceColumn>;

function revokeAction(pagePath: string) {
  return {
    label: "$page.settings.connected_agents.action.revoke",
    icon: "i-ph-plug",
    isVisible: true,
    color: "error" as const,
    variant: ButtonVariant.outline,
    target: {
      type: "api" as const,
      url: pageRoutePath(pagePath, `${CONNECTIONS_ROUTE}/{{row._id}}`),
      method: "DELETE" as const,
      successMessage: "$page.settings.connected_agents.action.revoke_success",
    },
    confirm: {
      title: "$page.settings.connected_agents.action.revoke_confirm_title",
      description:
        "$page.settings.connected_agents.action.revoke_confirm_description",
      color: "error" as const,
      icon: "i-ph-plug",
      confirmLabel: "$page.settings.connected_agents.action.revoke",
    },
  };
}

/**
 * The member's agent connections, in every workspace: the clients they let
 * reach `/dms/mcp` as them through OAuth, each with a Revoke button. The
 * assistant's own short-lived tokens are no connection and are not listed.
 */
@RegisterPage()
export class ConnectedAgentsSettingsController extends PageController(
  CONNECTED_AGENTS_SLUG,
  {
    displayName: "$page.settings.connected_agents.title",
    category: accountSettingsCategory,
    icon: AGENT_ICON,
    order: CONNECTED_AGENTS_ORDER,
    description: "$page.settings.connected_agents.description",
  },
) {
  static table = TableView.fromSource({
    caption: "$page.settings.connected_agents.table.caption",
    fetchUrl: pageRoutePath(CONNECTED_AGENTS_PATH, CONNECTIONS_ROUTE),
    labelKey: "clientName",
    searchPlaceholder: "$page.settings.connected_agents.search",
    defaultSort: { field: "createdAt", desc: true },
    columns: CONNECTION_COLUMNS,
    emptyStates: {
      firstRun: {
        title: "$page.settings.connected_agents.empty.title",
        description: "$page.settings.connected_agents.empty.description",
        icon: AGENT_ICON,
      },
    },
    footer: { countLabel: "$page.settings.connected_agents.footer_count" },
    rowActions: { custom: [revokeAction(CONNECTED_AGENTS_PATH)] },
  });

  @AuthUserWithPermission(ConnectedAgentsSettingsController)
  declare user: User;

  @Get(CONNECTIONS_ROUTE)
  list() {
    return listMemberConnections(String(this.user._id));
  }

  @Delete(`${CONNECTIONS_ROUTE}/:id`)
  revoke(@Parameter("id", "param") id: string) {
    return revokeMemberConnection(String(this.user._id), id);
  }
}

/**
 * Every agent connection into the workspace, whichever member it acts as,
 * for its owners to see and revoke.
 */
@RegisterPage()
export class WorkspaceAgentConnectionsController extends PageController(
  WORKSPACE_AGENTS_SLUG,
  {
    displayName: "$page.settings.workspace_agents.title",
    category: workspaceSettingsCategory,
    icon: AGENT_ICON,
    order: WORKSPACE_AGENTS_ORDER,
    permission: { id: WORKSPACE_AGENTS_PERMISSION_ID },
    description: "$page.settings.workspace_agents.description",
  },
) {
  static table = TableView.fromSource({
    caption: "$page.settings.workspace_agents.table.caption",
    fetchUrl: pageRoutePath(WORKSPACE_AGENTS_PATH, CONNECTIONS_ROUTE),
    labelKey: "clientName",
    searchPlaceholder: "$page.settings.connected_agents.search",
    defaultSort: { field: "createdAt", desc: true },
    columns: {
      ...CONNECTION_COLUMNS,
      clientName: { ...CONNECTION_COLUMNS.clientName, size: 194 },
      lastUsedAt: { ...CONNECTION_COLUMNS.lastUsedAt, isVisible: false },
      memberName: {
        name: "$page.settings.workspace_agents.column.member",
        order: 2,
        type: new DefaultDataTypes.StringType(),
        sortable: true,
        size: 155,
        display: new DefaultDisplays.IdentityDisplay({
          subtitleField: "memberEmail",
        }),
      },
    },
    emptyStates: {
      firstRun: {
        title: "$page.settings.workspace_agents.empty.title",
        description: "$page.settings.workspace_agents.empty.description",
        icon: AGENT_ICON,
      },
    },
    footer: { countLabel: "$page.settings.connected_agents.footer_count" },
    rowActions: { custom: [revokeAction(WORKSPACE_AGENTS_PATH)] },
  });

  @AuthUserWithPermission(WorkspaceAgentConnectionsController)
  declare user: User;

  @Get(CONNECTIONS_ROUTE)
  list(@Context() ctx: RequestContext) {
    return listWorkspaceConnections(getRequestTenantId(ctx));
  }

  @Delete(`${CONNECTIONS_ROUTE}/:id`)
  revoke(@Context() ctx: RequestContext, @Parameter("id", "param") id: string) {
    return revokeWorkspaceConnection(getRequestTenantId(ctx), id);
  }
}

/**
 * The page an MCP client's authorization request lands on: the signed-in
 * member sees the client's name, unverified, picks a workspace and a scope,
 * and approves or denies. Reached from the authorization endpoint only.
 */
@RegisterPage()
export class AgentConsentController extends PageController("agent-consent", {
  displayName: "$page.settings.agent_consent.title",
  category: accountSettingsCategory,
  icon: AGENT_ICON,
  hidden: true,
  parent: ConnectedAgentsSettingsController,
  description: "$page.settings.agent_consent.description",
}) {
  static consent = CustomComponent("DmsAgentConsent").meta({
    name: "$page.settings.agent_consent.title",
    icon: AGENT_ICON,
  });

  @AuthUserWithPermission(AgentConsentController)
  declare user: User;

  @Get("/requests/:id")
  load(@Parameter("id", "param") id: string) {
    return loadConsentRequest(id, this.user);
  }

  @Post("/requests/:id/approve")
  approve(@Parameter("id", "param") id: string, @JSONBody() body: unknown) {
    return approveConsent(
      id,
      this.user,
      assertValidation(body, (value) => ApprovalSchema.parse(value)),
    );
  }

  @Post("/requests/:id/deny")
  deny(@Parameter("id", "param") id: string) {
    return denyConsent(id);
  }
}
