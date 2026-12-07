import {
  Context,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert, assertValidation } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { HttpMethod } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Form } from "@antelopejs/interface-dms/base/form";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  pageRoutePath,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { z } from "zod";
import {
  readWorkspaceAgentActionSettings,
  saveWorkspaceAgentActionSettings,
  SystemStateModel,
  type WorkspaceAgentActionSettings,
} from "../../../db";

const TEXTS = "$page.settings.agent_actions";
const SETTINGS_URL = pageRoutePath(
  "/settings/workspace/agent-actions",
  "/settings",
);
const AGENT_ACTIONS_ORDER = 5;
const HTTP_FORBIDDEN = 403;
const HTTP_PRECONDITION_REQUIRED = 428;

const SettingsSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    platform_enabled: z.boolean().optional(),
    approval_required: z.boolean().optional(),
  })
  .refine(
    ({ enabled, platform_enabled, approval_required }) =>
      enabled !== undefined ||
      platform_enabled !== undefined ||
      approval_required !== undefined,
    "at least one switch",
  );

/** The switches as the page's form reads and saves them. */
interface AgentActionsSettings {
  /** The request workspace's switch. */
  enabled: boolean;
  /** Whether the request workspace's agent actions wait for the member's approval in the dashboard. */
  approval_required: boolean;
  /** The platform's switch. */
  platform_enabled: boolean;
  /** Whether the user may change the platform's switch. */
  platform_owner: boolean;
}

/**
 * Settings > Workspace > Agent actions: the switches that let agents run
 * dashboard actions through `/dms/mcp`. The workspace's switch is on by
 * default and held by whoever holds the page: the workspace's owners and the
 * roles granted it. The platform's switch, for every workspace at once, is off
 * until a platform owner turns it on; agents act in a workspace only while
 * both are on.
 */
@RegisterPage()
export class AgentActionsSettingsController extends PageController(
  "agent-actions",
  {
    displayName: "$menu.agent_actions",
    category: workspaceSettingsCategory,
    icon: "i-ph-robot",
    order: AGENT_ACTIONS_ORDER,
    description: "$page.settings.description.agent_actions",
  },
) {
  static settings = Form({
    saveMode: "instant",
    sectionNav: "none",
    fetchUrl: SETTINGS_URL,
    submitUrl: SETTINGS_URL,
    submitUrlMethod: HttpMethod.post,
    sections: [
      {
        id: "workspace",
        label: `${TEXTS}.section_title`,
        description: `${TEXTS}.section_description`,
        fields: [
          {
            id: "enabled",
            type: new DefaultDataTypes.BooleanType({
              display: "card",
              icon: "i-ph-robot",
              label: `${TEXTS}.enabled_title`,
              description: `${TEXTS}.enabled_description`,
            }),
            required: true,
            defaultValue: true,
          },
          {
            id: "approval_required",
            type: new DefaultDataTypes.BooleanType({
              display: "card",
              icon: "i-ph-hand-pointing",
              label: `${TEXTS}.approval_required_title`,
              description: `${TEXTS}.approval_required_description`,
            }),
            required: true,
            defaultValue: false,
          },
        ],
      },
      {
        id: "platform",
        label: `${TEXTS}.platform_section_title`,
        description: `${TEXTS}.platform_section_description`,
        fields: [
          {
            id: "platform_enabled",
            type: new DefaultDataTypes.BooleanType({
              display: "card",
              icon: "i-ph-globe",
              label: `${TEXTS}.platform_enabled_title`,
              description: `${TEXTS}.platform_enabled_description`,
            }),
            required: true,
            defaultValue: false,
            disabledWhen: { field: "platform_owner", in: [false] },
          },
        ],
      },
    ],
  }).meta({ name: "$menu.agent_actions", icon: "i-ph-robot" });

  @AuthUserWithPermission(AgentActionsSettingsController)
  declare user: User;

  private async settingsOf(tenantId: string): Promise<AgentActionsSettings> {
    const [workspace, state] = await Promise.all([
      readWorkspaceAgentActionSettings(tenantId),
      GetModel(SystemStateModel).getConfig(),
    ]);
    return {
      enabled: workspace.enabled,
      approval_required: workspace.approvalRequired,
      platform_enabled: state?.agent_actions_enabled === true,
      platform_owner: this.user.owner === true,
    };
  }

  @Get("/settings")
  getSettings(@Context() ctx: RequestContext): Promise<AgentActionsSettings> {
    return this.settingsOf(getRequestTenantId(ctx));
  }

  /**
   * Turns agent actions on or off for the request workspace, and, for a
   * platform owner, for the whole platform. The platform's switch is refused
   * to anyone else before anything is written.
   */
  @Post("/settings")
  async saveSettings(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
  ): Promise<AgentActionsSettings> {
    const { enabled, platform_enabled, approval_required } = assertValidation(
      body,
      (value) => SettingsSchema.parse(value),
    );
    assert(
      platform_enabled === undefined || this.user.owner === true,
      HTTP_FORBIDDEN,
      "error.forbidden",
    );
    if (platform_enabled !== undefined) {
      const model = GetModel(SystemStateModel);
      const state = await model.getConfig();
      assert(
        state,
        HTTP_PRECONDITION_REQUIRED,
        "$dms.refusals.system.state_not_found",
      );
      state.agent_actions_enabled = platform_enabled;
      state.updatedAt = new Date();
      await model.updateConfig(state);
    }
    const tenantId = getRequestTenantId(ctx);
    const workspace: Partial<WorkspaceAgentActionSettings> = {};
    if (enabled !== undefined) workspace.enabled = enabled;
    if (approval_required !== undefined) {
      workspace.approvalRequired = approval_required;
    }
    if (Object.keys(workspace).length > 0) {
      await saveWorkspaceAgentActionSettings(tenantId, workspace);
    }
    return this.settingsOf(tenantId);
  }
}
