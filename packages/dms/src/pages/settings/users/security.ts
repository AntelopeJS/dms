import {
  Context,
  Delete,
  Get,
  JSONBody,
  Parameter,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { Model } from "@antelopejs/interface-database-decorators";
import { sanitizeUser } from "@antelopejs/interface-dms/auth";
import {
  SessionModel,
  type User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  accountSettingsCategory,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import {
  changePassword,
  getSecurityOverview,
  listSessions,
  revokeOtherSessions,
  revokeSession,
} from "./account-credentials";
import { listLoginProviders, unlinkLoginProvider } from "./login-providers";
import { extractSessionClaims } from "./profile-helpers";
import {
  cancelEmailChange,
  confirmEmailChange,
  requestEmailChange,
} from "./email-change";
import {
  confirmEmailSetup,
  confirmTotpSetup,
  disableTwoFactorMethod,
  getTwoFactorStatus,
  markBackupCodesSaved,
  regenerateBackupCodes,
  requestTwoFactorEmailCode,
  startEmailSetup,
  startTotpSetup,
} from "./two-factor-operations";
import {
  authSchema,
  securitySchema,
  validateFields,
} from "../../../validation";
import { securityAttentionBadge } from "./security-attention";

/**
 * The account's sign-in security: password, sign-in email, login providers,
 * two-factor and sessions. Every credential change asks for the current
 * password, or for a code when the account has none.
 */
@RegisterPage()
export class SecuritySettingsController extends PageController("security", {
  displayName: "$menu.security",
  category: accountSettingsCategory,
  icon: "i-ph-shield-check",
  order: 3,
  description: "$page.settings.description.security",
}) {
  static statusComponent = CustomComponent("DmsSecurityStatus")
    .meta({
      name: "$page.settings.security.status_title",
      icon: "i-ph-gauge",
    })
    .navBadge({
      count: (_ctx, user) =>
        Promise.resolve(securityAttentionBadge(getTwoFactorStatus(user))),
    });

  static passwordComponent = CustomComponent("DmsSecurityPassword").meta({
    name: "$page.settings.security.password_title",
    icon: "i-ph-password",
  });

  static emailComponent = CustomComponent("DmsSecurityEmail").meta({
    name: "$page.settings.security.email_title",
    icon: "i-ph-envelope-simple",
  });

  static providersComponent = CustomComponent("DmsSecurityProviders").meta({
    name: "$page.settings.security.providers_title",
    icon: "i-ph-plugs-connected",
  });

  static twoFactorComponent = CustomComponent("DmsSecurityTwoFactor").meta({
    name: "$page.settings.two_factor.title",
    icon: "i-ph-shield-check",
  });

  static sessionsComponent = CustomComponent("DmsSecuritySessions").meta({
    name: "$page.settings.sessions.title",
    icon: "i-ph-devices",
  });

  @AuthUserWithPermission(SecuritySettingsController)
  declare user: User;

  @Get("/")
  getOverview(@Model(SessionModel) sessionModel: SessionModel) {
    return getSecurityOverview(this.user, sessionModel);
  }

  @Post("/password")
  updatePassword(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
    @Model(SessionModel) sessionModel: SessionModel,
    @Context() context: RequestContext,
  ) {
    return changePassword(
      this.user,
      validateFields(body, securitySchema.changePassword),
      {
        userModel,
        sessionModel,
        session: extractSessionClaims(context),
      },
    );
  }

  @Post("/email")
  requestEmailChange(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return requestEmailChange(
      this.user,
      validateFields(body, securitySchema.changeEmail),
      userModel,
    );
  }

  @Post("/email/confirm")
  async confirmEmailChange(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ): Promise<Partial<User>> {
    await confirmEmailChange(
      this.user,
      validateFields(body, securitySchema.confirmEmailChange),
      userModel,
    );
    return sanitizeUser(this.user);
  }

  @Delete("/email/pending")
  cancelEmailChange() {
    return cancelEmailChange(this.user);
  }

  @Get("/providers")
  getLoginProviders() {
    return listLoginProviders(this.user);
  }

  @Post("/providers/unlink")
  unlinkLoginProvider(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
    @Model(SessionModel) sessionModel: SessionModel,
    @Context() context: RequestContext,
  ) {
    return unlinkLoginProvider(
      this.user,
      validateFields(body, securitySchema.unlinkProvider),
      { userModel, sessionModel, session: extractSessionClaims(context) },
    );
  }

  @Get("/two-factor")
  getTwoFactorStatus() {
    return getTwoFactorStatus(this.user);
  }

  @Post("/two-factor/enable-totp")
  enableTotp(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return startTotpSetup(
      this.user,
      validateFields(body ?? {}, securitySchema.addTwoFactorMethod),
      userModel,
    );
  }

  @Post("/two-factor/confirm-totp")
  confirmTotp(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return confirmTotpSetup(
      this.user,
      validateFields(body, authSchema.confirmTotp),
      userModel,
    );
  }

  @Post("/two-factor/enable-email")
  enableEmail(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return startEmailSetup(
      this.user,
      validateFields(body ?? {}, securitySchema.addTwoFactorMethod),
      userModel,
    );
  }

  @Post("/two-factor/confirm-email")
  confirmEmail(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return confirmEmailSetup(
      this.user,
      validateFields(body, authSchema.confirmEmailMethod),
      userModel,
    );
  }

  @Post("/two-factor/disable")
  disableTwoFactor(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return disableTwoFactorMethod(
      this.user,
      validateFields(body, authSchema.disableTwoFactor),
      userModel,
    );
  }

  @Post("/two-factor/regenerate-backup")
  regenerateBackupCodes(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ) {
    return regenerateBackupCodes(
      this.user,
      validateFields(body, authSchema.regenerateBackup),
      userModel,
    );
  }

  @Post("/two-factor/backup-codes-saved")
  markBackupCodesSaved(@Model(UserModel) userModel: UserModel) {
    return markBackupCodesSaved(this.user, userModel);
  }

  @Post("/two-factor/request-email-code")
  requestTwoFactorEmailCode(@Model(UserModel) userModel: UserModel) {
    return requestTwoFactorEmailCode(this.user, userModel);
  }

  @Get("/sessions")
  getSessions(
    @Model(SessionModel) sessionModel: SessionModel,
    @Context() context: RequestContext,
  ) {
    return listSessions(this.user, {
      sessionModel,
      session: extractSessionClaims(context),
    });
  }

  @Delete("/other-sessions")
  revokeOtherSessions(
    @Model(UserModel) userModel: UserModel,
    @Model(SessionModel) sessionModel: SessionModel,
    @Context() context: RequestContext,
  ) {
    return revokeOtherSessions(this.user, {
      userModel,
      sessionModel,
      session: extractSessionClaims(context),
    });
  }

  @Delete("/sessions/:id")
  revokeSession(
    @Parameter("id", "param") id: string,
    @Model(SessionModel) sessionModel: SessionModel,
  ) {
    return revokeSession(this.user, id, sessionModel);
  }
}
