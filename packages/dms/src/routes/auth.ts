import {
  Context,
  Controller,
  Get,
  JSONBody,
  Parameter,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assertValidation } from "@antelopejs/interface-api-util";
import { Model } from "@antelopejs/interface-database-decorators";
import { AuthRawUser } from "@antelopejs/interface-dms/auth";
import {
  SessionModel,
  type User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { getAuthConfig } from "../config";
import { type ClientOrigin, resolveClientOrigin } from "../utils";
import { authSchema, firstIssueMessage } from "../validation";
import * as authRoutes from "./auth/index";
import type { OAuthAuthorizeUrl } from "./auth/oauth";
import type { LoginOutcome } from "./auth/session-response";
import { assertBelongsToTenant } from "./auth/tenant-membership";
import type {
  AuthResponse,
  PasswordResetResponse,
  TenantAssignmentRequiredResponse,
  TwoFactorRequiredResponse,
} from "./auth/types";

export class AuthController extends Controller("/api/auth") {
  @Model(UserModel)
  declare userModel: UserModel;

  @Model(SessionModel)
  declare sessionModel: SessionModel;

  @Parameter("user-agent", "header")
  declare userAgent: string;

  @Parameter("x-forwarded-for", "header")
  declare forwardedFor: string;

  @Parameter("x-dms-oauth-relay", "header")
  declare oauthRelayHeader: string;

  @Context()
  declare requestContext: RequestContext;

  private get clientIp(): string {
    return authRoutes.resolveRequestClientIp(
      {
        socketAddress: this.requestContext.rawRequest.socket.remoteAddress,
        forwardedFor: this.forwardedFor,
        headers: this.requestContext.rawRequest.headers,
      },
      getAuthConfig(),
    );
  }

  private get clientOrigin(): ClientOrigin {
    return resolveClientOrigin(
      this.clientIp,
      this.requestContext.rawRequest.headers,
    );
  }

  @Post("/signup")
  signup(@JSONBody() body: unknown): Promise<AuthResponse> {
    return authRoutes.signup(
      this.userModel,
      this.sessionModel,
      assertValidation(body, (value) => authSchema.signup.parse(value)),
      this.userAgent || "",
      this.clientOrigin,
    );
  }

  @Post("/validate-invite-token")
  validateInviteToken(
    @JSONBody() body: unknown,
  ): Promise<authRoutes.InviteLinkAnswer> {
    return authRoutes.validateInviteToken(
      assertValidation(body, (value) =>
        authSchema.validateInviteToken.parse(value),
      ),
    );
  }

  @Post("/login")
  login(
    @JSONBody() body: unknown,
  ): Promise<
    AuthResponse | TwoFactorRequiredResponse | TenantAssignmentRequiredResponse
  > {
    return authRoutes.login(
      this.userModel,
      this.sessionModel,
      assertValidation(body, (value) => authSchema.login.parse(value)),
      this.userAgent || "",
      this.clientOrigin,
    );
  }

  @Get("/oauth/:provider/authorize-url")
  oauthAuthorizeUrl(
    @Parameter("provider") provider: string,
  ): OAuthAuthorizeUrl {
    authRoutes.assertOAuthRelay(this.oauthRelayHeader);
    return authRoutes.buildOAuthAuthorizeUrl(provider);
  }

  @Post("/oauth/:provider/callback")
  oauthCallback(
    @Parameter("provider") provider: string,
    @JSONBody() body: unknown,
  ): Promise<LoginOutcome> {
    authRoutes.assertOAuthRelay(this.oauthRelayHeader);
    return authRoutes.oauthCallback({
      userModel: this.userModel,
      sessionModel: this.sessionModel,
      providerId: provider,
      body,
      userAgent: this.userAgent || "",
      origin: this.clientOrigin,
    });
  }

  @Post("/verify-2fa")
  verify2FA(
    @JSONBody() body: unknown,
  ): Promise<AuthResponse | TenantAssignmentRequiredResponse> {
    return authRoutes.verify2FA(
      this.userModel,
      this.sessionModel,
      assertValidation(
        body,
        (value) => authSchema.verify2FA.parse(value),
        firstIssueMessage,
      ),
      this.userAgent || "",
      this.clientOrigin,
    );
  }

  @Post("/session-handoff")
  sessionHandoff(@JSONBody() body: unknown): Promise<AuthResponse> {
    authRoutes.assertOAuthRelay(this.oauthRelayHeader);
    return authRoutes.redeemSessionHandoff(
      this.sessionModel,
      assertValidation(body, (value) => authSchema.sessionHandoff.parse(value)),
    );
  }

  @Post("/request-2fa-email")
  request2FAEmail(@JSONBody() body: unknown) {
    return authRoutes.request2FAEmail(
      this.userModel,
      assertValidation(
        body,
        (value) => authSchema.request2FAEmail.parse(value),
        firstIssueMessage,
      ),
    );
  }

  @Post("/refresh")
  refresh(@JSONBody() body: unknown): Promise<AuthResponse> {
    return authRoutes.refresh(
      this.sessionModel,
      assertValidation(body, (value) => authSchema.refresh.parse(value)),
    );
  }

  @Post("/switch-tenant")
  switchTenant(@JSONBody() body: unknown): Promise<AuthResponse> {
    return authRoutes.switchTenant(
      this.sessionModel,
      assertValidation(body, (value) =>
        authRoutes.switchTenantSchema.parse(value),
      ),
    );
  }

  @Get("/me")
  me(@AuthRawUser() user: User): Promise<Partial<User>> {
    return authRoutes.me(user);
  }

  /**
   * The signed-in user, while they may act in their token's tenant: what a
   * renewal checks, without new tokens.
   */
  @Get("/member")
  async member(@AuthRawUser() user: User): Promise<Partial<User>> {
    await assertBelongsToTenant(user, getRequestTenantId(this.requestContext));
    return authRoutes.me(user);
  }

  @Post("/logout")
  logout(@AuthRawUser() user: User, @JSONBody() body: unknown) {
    return authRoutes.logout(
      this.sessionModel,
      user,
      assertValidation(body, (value) => authSchema.logout.parse(value)),
    );
  }

  @Post("/verify-email")
  verifyEmail(
    @AuthRawUser() user: User,
    @JSONBody() body: unknown,
  ): Promise<void> {
    return authRoutes.verifyEmail(
      this.userModel,
      user,
      assertValidation(body, (value) => authSchema.verifyEmail.parse(value)),
    );
  }

  @Post("/request-email-verification")
  async requestEmailVerification(
    @AuthRawUser() user: User,
    @JSONBody() body: unknown,
  ): Promise<void> {
    const request = assertValidation(body, (value) =>
      authSchema.requestEmailVerification.parse(value),
    );
    if (request?.keep_live_code && authRoutes.hasLiveValidationCode(user))
      return;
    await authRoutes.requestEmailVerification(this.userModel, user);
  }

  @Post("/forgot-password")
  forgotPassword(@JSONBody() body: unknown): Promise<void> {
    return authRoutes.forgotPassword(
      this.userModel,
      assertValidation(body, (value) => authSchema.forgot.parse(value)),
    );
  }

  @Post("/validate-forgot-password-token")
  validateForgotPasswordToken(@JSONBody() body: unknown): Promise<void> {
    return authRoutes.validateForgotPasswordToken(
      this.userModel,
      assertValidation(body, (value) =>
        authSchema.validateForgotPasswordToken.parse(value),
      ),
    );
  }

  @Post("/reset-password")
  resetPassword(@JSONBody() body: unknown): Promise<PasswordResetResponse> {
    return authRoutes.resetPassword(
      this.userModel,
      this.sessionModel,
      assertValidation(body, (value) => authSchema.reset.parse(value)),
    );
  }
}
