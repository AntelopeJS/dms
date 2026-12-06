import {
  Context,
  Get,
  JSONBody,
  Parameter,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert, assertValidation } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditOrigin } from "@antelopejs/interface-dms/audit-trail";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDisplays } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  type ConfirmDialog,
  type ConfirmDialogSerialized,
  serializeConfirmDialog,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";
import type { TableViewSourceColumn } from "@antelopejs/interface-dms/base/table-view/source";
import type { ComposedText } from "@antelopejs/interface-dms/base/types";
import { ButtonVariant } from "@antelopejs/interface-dms/base/types/button";
import { getClientIp } from "@antelopejs/interface-dms/client-ip";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  pageRoutePath,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { z } from "zod";
import {
  decisionEventsOf,
  type McpActionProposal,
  McpActionProposalModel,
} from "../../db";
import { RecordAuditEvents } from "../../implementations/dms/audit-trail";
import { isAgentBearerToken } from "../../implementations/dms-auth";
import { userCategory } from "../../pages";
import { AGENT_APPROVALS_PAGE_PATH } from "../actions/approval";
import { confirmTextMatches } from "../actions/execute";
import {
  type ActionPreview,
  PreviewSchema,
  previewPlace,
  previewText,
} from "../actions/preview";

const TEXTS = "$page.settings.agent_approvals";
const ICON = "i-ph-hand-pointing";
const APPROVALS_ROUTE = "/approvals";
const APPROVALS_ORDER = 5.5;
const SOON_WITHIN_MS = 3 * 60 * 1000;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const USER_AGENT_MAX_LENGTH = 512;
const ACTION_COLUMN_WIDTH = 240;
const ROWS_COLUMN_WIDTH = 200;
const AGENT_COLUMN_WIDTH = 140;
const DATE_COLUMN_WIDTH = 132;

const ApproveSchema = z.strictObject({ confirmText: z.string().optional() });

/** One agent action waiting for the member's decision, as the page's table lists it. */
export interface AgentApprovalRow {
  _id: string;
  /** The action's label, as the preview words it. */
  action: string;
  /** The line under it: the table and its page. */
  place: string;
  /** How many rows it acts on. */
  rows: ComposedText;
  /** The line under the count: the rows it names. */
  rowNames: ComposedText | string;
  agent: string;
  requestedAt: string;
  expiresAt: string;
}

function rowsOf(preview: ActionPreview | undefined) {
  const count = preview?.rows.count ?? 0;
  const named = preview?.rows.named.map((row) => row.label).join(", ") ?? "";
  const more = count - (preview?.rows.named.length ?? 0);
  return {
    rows: { key: `${TEXTS}.rows`, params: { count } },
    rowNames:
      more > 0
        ? { key: `${TEXTS}.rows_more`, params: { names: named, count: more } }
        : named,
  };
}

function rowOf(proposal: McpActionProposal): AgentApprovalRow {
  const preview = PreviewSchema.safeParse(proposal.preview).data;
  return {
    _id: proposal._id,
    action: preview?.action.label ?? proposal.actionId,
    place: preview === undefined ? "" : previewPlace(preview),
    ...rowsOf(preview),
    agent: proposal.client ?? "",
    requestedAt: (
      proposal.approvalRequestedAt ?? proposal.createdAt
    ).toISOString(),
    expiresAt: proposal.expiresAt.toISOString(),
  };
}

async function dashboardOrigin(ctx: RequestContext): Promise<AuditOrigin> {
  const origin: AuditOrigin = { surface: "dashboard" };
  const ip = await getClientIp(ctx);
  if (ip !== "") origin.ip = ip;
  const userAgent = ctx.rawRequest.headers["user-agent"];
  if (userAgent) origin.userAgent = userAgent.slice(0, USER_AGENT_MAX_LENGTH);
  return origin;
}

function dateColumn(
  name: string,
  order: number,
  display: DefaultDisplays.RelativeDateDisplayOptions,
): TableViewSourceColumn {
  return {
    name,
    order,
    type: new DefaultDataTypes.DateType(),
    sortable: true,
    size: DATE_COLUMN_WIDTH,
    display: new DefaultDisplays.RelativeDateDisplay(display),
  };
}

const COLUMNS = {
  action: {
    name: `${TEXTS}.column.action`,
    order: 1,
    type: new DefaultDataTypes.StringType(),
    sortable: true,
    size: ACTION_COLUMN_WIDTH,
    display: new DefaultDisplays.IdentityDisplay({
      icon: ICON,
      subtitleField: "place",
    }),
  },
  rows: {
    name: `${TEXTS}.column.rows`,
    order: 2,
    type: new DefaultDataTypes.StringType(),
    size: ROWS_COLUMN_WIDTH,
    display: new DefaultDisplays.TwoLineDisplay({ subField: "rowNames" }),
  },
  agent: {
    name: `${TEXTS}.column.agent`,
    order: 3,
    type: new DefaultDataTypes.StringType(),
    sortable: true,
    size: AGENT_COLUMN_WIDTH,
  },
  requestedAt: dateColumn(`${TEXTS}.column.requested`, 4, {}),
  expiresAt: dateColumn(`${TEXTS}.column.expires`, 5, {
    soonWithinMs: SOON_WITHIN_MS,
  }),
} satisfies Record<string, TableViewSourceColumn>;

const APPROVE_URL = pageRoutePath(
  AGENT_APPROVALS_PAGE_PATH,
  `${APPROVALS_ROUTE}/{{row._id}}/approve`,
);
const DENY_URL = pageRoutePath(
  AGENT_APPROVALS_PAGE_PATH,
  `${APPROVALS_ROUTE}/{{row._id}}/deny`,
);
const DIALOG_URL = pageRoutePath(
  AGENT_APPROVALS_PAGE_PATH,
  `${APPROVALS_ROUTE}/{{row.id}}/dialog`,
);

/**
 * Settings > Account > Agent approvals: the agent actions that wait for the
 * signed-in member in the request workspace, each with Approve and Deny. Only
 * the member's own answer here, signed in, confirms a proposal that was put on
 * this page; an MCP client's own tool approval never does. Every member
 * reaches it.
 */
@RegisterPage()
export class AgentApprovalsSettingsController extends PageController(
  "agent-approvals",
  {
    displayName: `${TEXTS}.title`,
    category: userCategory,
    icon: ICON,
    order: APPROVALS_ORDER,
    description: `${TEXTS}.description`,
  },
) {
  static table = TableView.fromSource({
    caption: `${TEXTS}.table.caption`,
    fetchUrl: pageRoutePath(AGENT_APPROVALS_PAGE_PATH, APPROVALS_ROUTE),
    labelKey: "action",
    searchPlaceholder: `${TEXTS}.search`,
    defaultSort: { field: "requestedAt", desc: true },
    columns: COLUMNS,
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: ICON,
      },
    },
    footer: { countLabel: `${TEXTS}.footer_count` },
    rowActions: {
      custom: [
        {
          label: `${TEXTS}.action.approve`,
          icon: "i-ph-check",
          isVisible: true,
          variant: ButtonVariant.outline,
          target: {
            type: "api",
            url: APPROVE_URL,
            method: "POST",
            successMessage: `${TEXTS}.action.approve_success`,
          },
          confirm: { from: DIALOG_URL },
        },
        {
          label: `${TEXTS}.action.deny`,
          icon: "i-ph-x",
          isVisible: true,
          color: "error",
          variant: ButtonVariant.outline,
          target: {
            type: "api",
            url: DENY_URL,
            method: "POST",
            successMessage: `${TEXTS}.action.deny_success`,
          },
          confirm: {
            title: `${TEXTS}.action.deny_confirm_title`,
            description: `${TEXTS}.action.deny_confirm_description`,
            color: "error",
            icon: "i-ph-x",
            confirmLabel: `${TEXTS}.action.deny`,
          },
        },
      ],
    },
  }).meta({ name: `${TEXTS}.table.caption`, icon: ICON });

  @AuthUserWithPermission(AgentApprovalsSettingsController)
  declare user: User;

  private async ownProposal(
    ctx: RequestContext,
    id: string,
  ): Promise<McpActionProposal> {
    assert(
      !isAgentBearerToken(ctx.rawRequest.headers.authorization),
      HTTP_FORBIDDEN,
      `${TEXTS}.error.agent`,
    );
    const proposal = await GetModel(
      McpActionProposalModel,
      getRequestTenantId(ctx),
    ).find(id);
    assert(
      proposal !== undefined &&
        proposal.userId === String(this.user._id) &&
        proposal.approvalRequestedAt !== undefined,
      HTTP_NOT_FOUND,
      `${TEXTS}.error.not_found`,
    );
    return proposal;
  }

  private async waitingProposal(
    ctx: RequestContext,
    id: string,
  ): Promise<McpActionProposal> {
    const proposal = await this.ownProposal(ctx, id);
    assert(
      proposal.answer === undefined &&
        proposal.usedAt === undefined &&
        proposal.expiresAt > new Date(),
      HTTP_CONFLICT,
      `${TEXTS}.error.gone`,
    );
    return proposal;
  }

  @Get(APPROVALS_ROUTE)
  async list(
    @Context() ctx: RequestContext,
  ): Promise<{ results: AgentApprovalRow[]; total: number }> {
    const waiting = await GetModel(
      McpActionProposalModel,
      getRequestTenantId(ctx),
    ).waitingForApproval(String(this.user._id), new Date());
    const results = waiting.map(rowOf);
    return { results, total: results.length };
  }

  /** The dialog Approve asks in: the action as text, and the text to type when its dialog asks for one. */
  @Get(`${APPROVALS_ROUTE}/:id/dialog`)
  async dialog(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
  ): Promise<ConfirmDialogSerialized> {
    const proposal = await this.waitingProposal(ctx, id);
    const preview = PreviewSchema.safeParse(proposal.preview).data;
    const confirmText = preview?.dialog?.confirmText;
    const dialog: ConfirmDialog = {
      title: `${TEXTS}.dialog.title`,
      description: `${TEXTS}.dialog.description`,
      params: {
        preview:
          preview === undefined ? proposal.actionId : previewText(preview),
      },
      icon: ICON,
      confirmLabel: `${TEXTS}.action.approve`,
    };
    if (confirmText !== undefined) {
      dialog.fields = [
        {
          id: "confirmText",
          type: new DefaultDataTypes.StringType(),
          label: `${TEXTS}.dialog.confirm_text_label`,
          hint: confirmText,
          required: true,
        },
      ];
    }
    return serializeConfirmDialog(dialog);
  }

  /**
   * Approves the proposal, with the text the member typed when its dialog
   * asks for one: a text that does not match is refused before anything is
   * written. The run itself stays with the agent's `execute_action`, which
   * reads this approval.
   */
  @Post(`${APPROVALS_ROUTE}/:id/approve`)
  async approve(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
    @JSONBody() body: unknown,
  ): Promise<{ approved: true }> {
    const proposal = await this.waitingProposal(ctx, id);
    const { confirmText } = assertValidation(body ?? {}, (value) =>
      ApproveSchema.parse(value),
    );
    assert(
      confirmTextMatches(proposal, confirmText),
      HTTP_BAD_REQUEST,
      `${TEXTS}.error.confirm_text`,
    );
    const tenantId = getRequestTenantId(ctx);
    const patch: Partial<McpActionProposal> = { answer: "accept" };
    if (confirmText !== undefined) patch.answerContent = { confirmText };
    assert(
      await GetModel(McpActionProposalModel, tenantId).transition(
        proposal,
        patch,
      ),
      HTTP_CONFLICT,
      `${TEXTS}.error.gone`,
    );
    await RecordAuditEvents(
      decisionEventsOf(
        { tenantId, user: this.user },
        proposal,
        "approved",
        await dashboardOrigin(ctx),
      ),
    );
    return { approved: true };
  }

  /**
   * Denies the proposal: it is spent and recorded as declined here, so the
   * agent's `execute_action` finds it declined and runs nothing.
   */
  @Post(`${APPROVALS_ROUTE}/:id/deny`)
  async deny(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
  ): Promise<{ denied: true }> {
    const proposal = await this.waitingProposal(ctx, id);
    const tenantId = getRequestTenantId(ctx);
    assert(
      await GetModel(McpActionProposalModel, tenantId).transition(proposal, {
        answer: "decline",
        usedAt: new Date(),
        outcome: { ok: false, code: "declined" },
      }),
      HTTP_CONFLICT,
      `${TEXTS}.error.gone`,
    );
    await RecordAuditEvents(
      decisionEventsOf(
        { tenantId, user: this.user },
        proposal,
        "declined",
        await dashboardOrigin(ctx),
      ),
    );
    return { denied: true };
  }
}
