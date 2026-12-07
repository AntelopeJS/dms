import {
  Get,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import { assertValidation } from "@antelopejs/interface-api-util";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  accountSettingsCategory,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { z } from "zod";
import {
  approveConsent,
  denyConsent,
  loadConsentRequest,
} from "../../implementations/dms-auth/services";
import { AGENT_ICON } from "./connections";
import { MyAiAgentsController } from "./page";

const ApprovalSchema = z.object({
  tenantId: z.string().trim().min(1),
  scope: z.enum(["read", "read-write"]),
});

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
  parent: MyAiAgentsController,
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
