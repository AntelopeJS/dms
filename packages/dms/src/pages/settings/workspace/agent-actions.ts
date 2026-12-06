import { Get, JSONBody, Post } from "@antelopejs/interface-api";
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
import { z } from "zod";
import { SystemStateModel } from "../../../db";

const TEXTS = "$page.settings.agent_actions";
const SETTINGS_URL = pageRoutePath(
  "/settings/workspace/agent-actions",
  "/settings",
);
const AGENT_ACTIONS_ORDER = 5;
const HTTP_FORBIDDEN = 403;
const HTTP_PRECONDITION_REQUIRED = 428;

const SettingsSchema = z.object({ enabled: z.boolean() });

/** The switch as the page's form reads and saves it. */
interface AgentActionsSettings {
  enabled: boolean;
}

/**
 * Settings > Workspace > Agent actions: the platform-wide switch, for every
 * workspace at once, that lets agents run dashboard actions through
 * `/dms/mcp`, off until an owner turns it on. Only platform owners reach it.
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
    ownerOnly: true,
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
        id: "actions",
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
            defaultValue: false,
          },
        ],
      },
    ],
  }).meta({ name: "$menu.agent_actions", icon: "i-ph-robot" });

  @AuthUserWithPermission(AgentActionsSettingsController)
  declare user: User;

  private assertOwner(): void {
    assert(this.user.owner === true, HTTP_FORBIDDEN, "error.forbidden");
  }

  @Get("/settings")
  async getSettings(): Promise<AgentActionsSettings> {
    this.assertOwner();
    const state = await GetModel(SystemStateModel).getConfig();
    return { enabled: state?.agent_actions_enabled === true };
  }

  /** Turns agent actions on or off for the whole platform, at once. */
  @Post("/settings")
  async saveSettings(@JSONBody() body: unknown): Promise<AgentActionsSettings> {
    this.assertOwner();
    const { enabled } = assertValidation(body, (value) =>
      SettingsSchema.parse(value),
    );
    const model = GetModel(SystemStateModel);
    const state = await model.getConfig();
    assert(
      state,
      HTTP_PRECONDITION_REQUIRED,
      "$dms.refusals.system.state_not_found",
    );
    state.agent_actions_enabled = enabled;
    state.updatedAt = new Date();
    await model.updateConfig(state);
    return { enabled };
  }
}
