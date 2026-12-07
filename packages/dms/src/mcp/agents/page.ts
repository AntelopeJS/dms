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
import { MY_AI_AGENTS_PATH } from "@antelopejs/interface-dms/ai";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { Tab, type TabItem } from "@antelopejs/interface-dms/base/tab";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  accountSettingsCategory,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { aiConfig } from "../../ai/config";
import {
  approvalDialog,
  APPROVALS_ROUTE,
  approvalsTable,
  ApproveSchema,
  approveProposal,
  denyProposal,
  listApprovals,
} from "./approvals";
import {
  AGENT_ICON,
  CONNECTIONS_ROUTE,
  connectionsTable,
} from "./connections";
import {
  listMemberConnections,
  revokeMemberConnection,
} from "./connections-store";
import { HISTORY_ROUTE, historyTable, listHistory } from "./history";
import {
  ClaudeLinkSchema,
  CodexCallbackSchema,
  saveClaude,
  saveCodex,
  SUBSCRIPTION_ROUTE,
  subscriptionBanner,
  subscriptionContent,
  unlink,
} from "./subscription";

const TEXTS = "$page.settings.ai_agents";
const PAGE_ORDER = 5;

const TABS: TabItem[] = [
  {
    label: `${TEXTS}.tabs.connections`,
    slot: "connections",
    icon: "i-ph-plug",
  },
  {
    label: `${TEXTS}.tabs.approvals`,
    slot: "approvals",
    icon: "i-ph-hand-pointing",
  },
  {
    label: `${TEXTS}.tabs.history`,
    slot: "history",
    icon: "i-ph-clock-counter-clockwise",
  },
];

const SUBSCRIPTION_TAB: TabItem = {
  label: `${TEXTS}.tabs.subscription`,
  slot: "subscription",
  icon: "i-ph-key",
};

/**
 * The tabs, read once the AI configuration is: AI subscription only while
 * each member runs the assistant on their own.
 */
function tabs() {
  const memberSubscription = aiConfig().subscription === "member";
  const tab = Tab({
    items: memberSubscription ? [...TABS, SUBSCRIPTION_TAB] : TABS,
    persistState: true,
    variant: "link",
  })
    .child("connections", connectionsTable(MY_AI_AGENTS_PATH), {
      slot: "connections",
    })
    .child("approvals", approvalsTable(MY_AI_AGENTS_PATH), {
      slot: "approvals",
    })
    .child("history", historyTable(MY_AI_AGENTS_PATH), { slot: "history" });
  return memberSubscription
    ? tab.child("subscription", subscriptionBanner(MY_AI_AGENTS_PATH), {
        slot: "subscription",
      })
    : tab;
}

/**
 * Settings > Account > My AI agents: the external agents the member connected
 * (Connections), the actions their agents wait for them to approve
 * (Approvals), what their agents did (History) and, while each member runs
 * the assistant on their own subscription, the Claude or Codex they linked
 * (AI subscription). Every member reaches it; each tab shows only the
 * member's own.
 */
@RegisterPage()
export class MyAiAgentsController extends PageController("ai-agents", {
  displayName: `${TEXTS}.title`,
  category: accountSettingsCategory,
  icon: AGENT_ICON,
  order: PAGE_ORDER,
  description: `${TEXTS}.description`,
}) {
  static tabs = tabs().meta({ name: `${TEXTS}.title`, icon: AGENT_ICON });

  @AuthUserWithPermission(MyAiAgentsController)
  declare user: User;

  @Get(CONNECTIONS_ROUTE)
  connections() {
    return listMemberConnections(String(this.user._id));
  }

  @Delete(`${CONNECTIONS_ROUTE}/:id`)
  revoke(@Parameter("id", "param") id: string) {
    return revokeMemberConnection(String(this.user._id), id);
  }

  @Get(APPROVALS_ROUTE)
  approvals(@Context() ctx: RequestContext) {
    return listApprovals(ctx, this.user);
  }

  @Get(`${APPROVALS_ROUTE}/:id/dialog`)
  dialog(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
  ) {
    return approvalDialog(ctx, this.user, id);
  }

  @Post(`${APPROVALS_ROUTE}/:id/approve`)
  approve(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
    @JSONBody() body: unknown,
  ) {
    const parsed = assertValidation(body ?? {}, (value) =>
      ApproveSchema.parse(value),
    );
    return approveProposal(ctx, this.user, id, parsed);
  }

  @Post(`${APPROVALS_ROUTE}/:id/deny`)
  deny(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
  ) {
    return denyProposal(ctx, this.user, id);
  }

  @Get(HISTORY_ROUTE)
  history(@Context() ctx: RequestContext) {
    return listHistory(ctx, this.user);
  }

  @Get(SUBSCRIPTION_ROUTE)
  subscription() {
    return subscriptionContent(MY_AI_AGENTS_PATH, this.user);
  }

  @Post(`${SUBSCRIPTION_ROUTE}/claude`)
  linkClaude(@JSONBody() body: unknown) {
    return saveClaude(
      this.user,
      assertValidation(body, (value) => ClaudeLinkSchema.parse(value)),
    );
  }

  @Post(`${SUBSCRIPTION_ROUTE}/codex`)
  linkCodex(@JSONBody() body: unknown) {
    return saveCodex(
      this.user,
      assertValidation(body, (value) => CodexCallbackSchema.parse(value)),
    );
  }

  @Post(`${SUBSCRIPTION_ROUTE}/unlink`)
  unlink() {
    return unlink(this.user);
  }
}
