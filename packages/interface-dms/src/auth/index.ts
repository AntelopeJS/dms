import type { RequestContext } from "@antelopejs/interface-api";
import { InterfaceFunction } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { ExecuteHooks, Hook } from "../hooks";
import type { SessionModel, User, UserModel } from "./db";
import { fireAndForget } from "../utils/fire-and-forget";
import type { ParsedUserAgent } from "./internal/user-agent";
import type { IssuedMemberToken, MemberTokenGrant } from "./member-tokens";
import { CreateJwtAuthDecorator } from "./internal/jwt-auth-decorator";
import { setBearerVerifier } from "./internal/request-audit-source";
import {
  bindVerifiedRequestPrincipal,
  unauthorized,
} from "./internal/request-authenticators";
import { DEFAULT_TENANT_ID } from "../constants";
import { isBoolean, isString } from "../utils/internal/type-check";

export * from "./verified-identity";

export * from "./external-identities";

export * from "./request-authenticators";
export * from "./member-tokens";

setBearerVerifier((token) => internal.IfAuthUserAuthenticator(token));

/**
 * Sending account e-mails and reading a user agent are DMS behaviour, not
 * contract: the templates, the mailer and the parser are the module's. Declared
 * here because the registration and session flows below need them.
 *
 * @internal
 */
export const NotifyWelcome =
  InterfaceFunction<(userId: string, name: string) => void>();

/** @internal */
export const NotifyCollaboratorJoined =
  InterfaceFunction<
    (ownerIds: string[], name: string, email: string) => void
  >();

/** @internal */
export const ParseUserAgent =
  InterfaceFunction<(userAgent: string) => ParsedUserAgent>();

/**
 * What the authentication decorators read from a bearer token before they load
 * its user. The token's signature and expiry are checked by then. The validator
 * that receives this value checks its purpose, its user and its session.
 */
export interface TenantTokenInput {
  /**
   * The tenant the token was issued for. It does not prove that the user is
   * still a member of it.
   */
  tenantId: string;
  /** `_id` of the user the token was issued for. */
  id: string;
  /**
   * The bearer token as the client sent it. The validator reads the claims it
   * trusts from this token, not from the fields beside it.
   */
  rawToken: string;
}

/**
 * Authenticate the request's bearer token and return the validated `User`.
 * Throws 401 when the token is missing or invalid. Building block for
 * authorization guards layered on top of this interface (see
 * `@antelopejs/interface-dms/guards`).
 *
 * It makes the checks of `AuthUser`, the email validation included, and binds
 * the user and the tenant to the request, which `getRequestTenantId` then
 * answers. Each call reads the user and the session from the database, while the
 * auth decorators of one request share one read and one `User` object.
 *
 * @param ctx The request context a parameter provider receives
 * @throws HTTPResult 401 when the token is missing or refused, when the user's
 * email must be validated and is not, or when the request already carries
 * another user or tenant
 * @throws HTTPResult 503 when the database cannot be read to verify the token
 */
export async function authenticateRequestUser(
  ctx: RequestContext,
): Promise<User> {
  const authHeader = ctx.rawRequest?.headers?.authorization;
  const token = isString(authHeader) ? authHeader.split(" ")[1] : undefined;
  const decoded = await internal.AuthUserAuthenticator(token);
  const validated = await internal.AuthUserValidator(decoded);
  if (!validated || isBoolean(validated)) {
    throw unauthorized();
  }
  bindVerifiedRequestPrincipal(ctx, {
    userId: validated._id,
    tenantId: decoded.tenantId || DEFAULT_TENANT_ID,
  });
  return validated;
}

/**
 * @internal
 */
export namespace internal {
  export const AuthUserAuthenticator =
    InterfaceFunction<(data: string | undefined) => TenantTokenInput>();

  export const IfAuthUserAuthenticator =
    InterfaceFunction<
      (data: string | undefined) => TenantTokenInput | undefined
    >();

  export const AuthRawUserValidator =
    InterfaceFunction<(data: TenantTokenInput) => boolean | User>();

  export const AuthUserValidator =
    InterfaceFunction<(data: TenantTokenInput) => boolean | User>();

  export const IfAuthUserValidator =
    InterfaceFunction<
      (data: TenantTokenInput | undefined) => User | undefined
    >();

  export const AuthOwnerOnlyValidator =
    InterfaceFunction<(data: TenantTokenInput) => boolean | User>();
}

/**
 * Authentication decorator that returns raw user data, ignoring email validation.
 *
 * It refuses the same tokens as `AuthUser` and injects the same row, secrets
 * included. Use it on a route a user must reach before their email is
 * validated, such as the one that sends a new code.
 */
export const AuthRawUser = CreateJwtAuthDecorator({
  authenticator: internal.AuthUserAuthenticator,
  validator: internal.AuthRawUserValidator,
});

/**
 * Authentication decorator that provides the `User` instance and enforces email validation
 * if required by the configuration.
 *
 * - No token, or one that is malformed, badly signed, expired, issued for
 *   another purpose or naming no user, gets a 401. The message is the same for
 *   every refused token, so it does not tell whether an account exists.
 * - A token whose session was signed out gets a 401 (`error.session_expired`).
 * - With `auth.mustValidateEmail` on, a user whose email is not validated gets
 *   a 401 (`$dms.refusals.auth.email_not_validated`).
 * - A request gets a 503 when the database cannot be read to verify its token.
 *
 * It checks no tenant membership, which the tenant guards do
 * (`AuthTenantMember`). The injected row holds authentication secrets: pass it
 * through `sanitizeUser` before it leaves in a response.
 *
 * On a property or on the controller class, it guards every route of the
 * controller.
 *
 * A validator passed to the decorator (`@AuthUser(callback)`) replaces the
 * DMS one. The signature and the expiry of the token are still checked, but
 * its purpose, its session and its user are not, and the request is bound to
 * no tenant.
 */
export const AuthUser = CreateJwtAuthDecorator({
  authenticator: internal.AuthUserAuthenticator,
  validator: internal.AuthUserValidator,
});

/**
 * Optional authentication decorator that returns User | undefined without throwing 401
 * Use this for routes that work both when authenticated and unauthenticated
 *
 * It makes the checks of `AuthUser` and injects `undefined` when one fails: a
 * missing, malformed, expired or refused token, or an email that must be
 * validated and is not. An expired token gets no 401, so nothing tells the
 * client to refresh it. A request still gets a 503 when the database cannot be
 * read to verify its token.
 */
export const IfAuthUser = CreateJwtAuthDecorator({
  authenticator: internal.IfAuthUserAuthenticator,
  validator: internal.IfAuthUserValidator,
});

/**
 * Authentication decorator that requires the authenticated user to be a platform
 * owner (`User.owner === true`). Throws 401 when no token is provided and 403
 * when the user is authenticated but not an owner.
 *
 * It makes every check of `AuthUser` first, the email validation included. The
 * message of the 403 is `$dms.refusals.auth.owner_only`. It takes no validator.
 *
 * Used to gate all module routes (`/modules/<id>/...`) per the SaaS security
 * convention: modules are owner-only administration spaces. The DMS applies it
 * to the pages of a module and to the pages that set `ownerOnly`, except those
 * that set `publicAccess` or `authOnly`.
 *
 * @returns Authentication decorator
 */
export const AuthOwnerOnly = () => {
  const decorator = CreateJwtAuthDecorator({
    authenticator: internal.AuthUserAuthenticator,
    validator: (data) => internal.AuthOwnerOnlyValidator(data),
  });
  return decorator();
};

/**
 * Generate an access token for a user
 * @param tenantId The tenant the token is issued for
 * @param user The user the token is issued for. Replacing their `authKey`
 * invalidates the token
 * @param sessionId The id `createSession` returned. The type lets it be left
 * out, but no token is issued without it. Deleting the session invalidates the
 * token
 * @returns A valid access token for a duration defined in the configuration (`accessTokenLifetime`)
 * and that duration in milliseconds, one hour by default
 * @throws Error when `sessionId` is missing or empty
 */
export const generateAccessToken =
  InterfaceFunction<
    (
      tenantId: string,
      user: User,
      sessionId?: string,
    ) => { expiresIn: number; token: string }
  >();

/**
 * Issues a member token: an opaque credential that lets an agent act as one
 * member in one tenant, within a scope, until it expires or is revoked. Only
 * a hash of the secret is stored. A token bound to a sign-in session stops
 * working once that session ends.
 *
 * @throws Error when the grant is invalid, when the user does not exist or is
 * not a member of the tenant (a platform owner needs no membership), or when
 * the session is not theirs
 */
export const issueMemberToken =
  InterfaceFunction<(grant: MemberTokenGrant) => Promise<IssuedMemberToken>>();

/** Revokes a member token at once; revoking an unknown or expired one does nothing. */
export const revokeMemberToken =
  InterfaceFunction<(token: string) => Promise<void>>();

/**
 * Generate a refresh token for a user
 *
 * It does not store the token. Pass it to `SessionModel.replaceRefreshToken` or
 * `SessionModel.rotateRefreshToken`, which make it the session's current one.
 * @param tenantId The tenant the token is issued for
 * @param user The user the token is issued for. Replacing their `authKey`
 * invalidates the token
 * @param sessionId The id `createSession` returned. The type lets it be left
 * out, but no token is issued without it
 * @returns A valid refresh token for a duration defined in the configuration (`refreshTokenLifetime`)
 * and that duration in milliseconds, 30 days by default
 * @throws Error when `sessionId` is missing or empty
 */
export const generateRefreshToken =
  InterfaceFunction<
    (
      tenantId: string,
      user: User,
      sessionId?: string,
    ) => { expiresIn: number; token: string }
  >();

/**
 * Validate a refresh token and return the user id and tenantId
 *
 * It checks the signature, the expiry and the purpose of the token, and that
 * its user still exists with the same `authKey`. It does not read the session.
 * The caller still checks that the session exists, that the token is its
 * current one (`isCurrentRefreshToken`) and that the user still
 * has access to the tenant.
 * @param token The refresh token as the client sent it
 * @returns The user id and tenantId, with the `sessionId` every refresh token
 * carries
 * @throws HTTPResult 401 (`$dms.refusals.auth.invalid_session_token`) for every
 * refused token, with the same message, so it does not tell whether an account
 * exists
 * @throws HTTPResult 503 when the database cannot be read to verify the token
 */
export const validateRefreshToken =
  InterfaceFunction<
    (token: string) => { id: string; tenantId: string; sessionId?: string }
  >();

/**
 * Issues the token a user holds between the password check and the second
 * factor. It is valid for 5 minutes, which `expiresIn` gives in milliseconds.
 * It opens no session, and the authentication decorators refuse it.
 *
 * @param tenantId The tenant to open the session in once the code checks out.
 * The DMS passes an empty one for a user who belongs to no tenant: a right
 * code then gets a tenant-assignment token.
 */
export const generateTwoFactorToken =
  InterfaceFunction<
    (tenantId: string, user: User) => { token: string; expiresIn: number }
  >();

/**
 * Checks a token of `generateTwoFactorToken` and returns its claims with the
 * user it names, read from the database. It does not check the second factor,
 * and the same token passes again until it expires.
 *
 * @throws HTTPResult 401 (`error.invalid_2fa_token`) for every refused token,
 * with the same message, so it does not tell whether an account exists
 * @throws HTTPResult 503 when the database cannot be read to verify the token
 */
export const validateTwoFactorToken = InterfaceFunction<
  (token: string) => {
    id: string;
    tenantId: string;
    purpose?: string;
    user: User;
  }
>();

/**
 * Issues the token of a user whose credentials are valid but who belongs to no
 * tenant yet, so that a flow can pick or create one. It names no tenant. It is
 * valid for 15 minutes, which `expiresIn` gives in milliseconds. The
 * authentication decorators refuse it. The flow asks for no second factor:
 * check the one of a user with `twoFactorMethods` first.
 */
export const generateTenantAssignmentToken =
  InterfaceFunction<(user: User) => { token: string; expiresIn: number }>();

/**
 * Checks a token of `generateTenantAssignmentToken` and returns the user it
 * names, read from the database.
 *
 * @throws HTTPResult 401 (`$dms.refusals.auth.invalid_tenant_assignment_token`)
 * for every refused token, with the same message, so it does not tell whether
 * an account exists
 * @throws HTTPResult 503 when the database cannot be read to verify the token
 */
export const validateTenantAssignmentToken =
  InterfaceFunction<(token: string) => { id: string; user: User }>();

/**
 * Sends `code` to `user.email` as their second factor, in the user's language
 * (English when the DMS has no translation for it). It stores nothing. It
 * resolves once the mail provider accepts the email.
 *
 * @throws Error when the email cannot be rendered or sent
 */
export const send2FAEmail =
  InterfaceFunction<(user: User, code: string) => Promise<void>>();

/**
 * Sends the `validationToken` that `user` holds to `user.email`, in the user's
 * language (English when the DMS has no translation for it). Generate the code
 * and save it on the user first. It resolves once the mail provider accepts the
 * email.
 *
 * @throws Error when the email cannot be rendered or sent
 */
export const sendEmailValidationEmail =
  InterfaceFunction<(user: User) => Promise<void>>();
/**
 * Sends the `forgotPasswordToken` that `user` holds to `user.email`, in the
 * user's language (English when the DMS has no translation for it). Generate
 * the code and save it on the user first. It resolves once the mail provider
 * accepts the email.
 *
 * @throws Error when the email cannot be rendered or sent
 */
export const sendEmailForgotEmail =
  InterfaceFunction<(user: User) => Promise<void>>();
/**
 * What an invitation email can say about where it leads. Every field is
 * optional: without them the email keeps its generic wording.
 */
export interface AdminInviteEmailContext {
  /** The workspace the invitee is joining. */
  workspaceName?: string;
  /** Who sent the invitation. */
  inviterName?: string;
  /** The invitee's language (`en`, `fr`, ...); English when unsupported. */
  language?: string;
}

/**
 * Sends an invitation to `email`, which needs no user row. Its link opens the
 * dashboard's `/auth/signup` with `token`, and the text says that the
 * invitation expires after 7 days. It creates no invitation:
 * `inviteUserToTenant` creates one and sends this email. It resolves once the
 * mail provider accepts the email. A caller that created the token says so
 * with `callerEmailsLink`.
 *
 * @param token The token of the invitation, which the signup link carries
 * @param inviteeName The invitee's name, which the signup link carries too
 * @throws Error when the email cannot be rendered or sent
 */
export const sendAdminInviteEmail =
  InterfaceFunction<
    (
      email: string,
      token: string,
      inviteeName?: string,
      context?: AdminInviteEmailContext,
    ) => Promise<void>
  >();

/**
 * Remove sensitive keys from a user
 *
 * It removes `_internal`, which holds the hash of the password, then `authKey`,
 * the validation and forgot-password tokens with their request dates, and the
 * two-factor secrets, codes and last accepted step. It also removes the keys
 * listed in `auth.userSensitiveKeys`, where a dotted key reaches a nested
 * property.
 * @param user The row to copy, which keeps its keys
 * @returns Partial user without sensitive keys
 */
export const sanitizeUser = InterfaceFunction<(user: User) => Partial<User>>();

/** Who an access or refresh token names. */
export interface JwtUserPayload {
  id: string;
  tenantId: string;
  /** `_id` of the `Session` row. Every access and refresh token carries it. */
  sessionId?: string;
}

async function notifyAccountCreation(
  userModel: UserModel,
  user: User,
): Promise<void> {
  fireAndForget(NotifyWelcome(user._id, user.name), "welcome notification");

  try {
    const owners = await userModel.getOwners();
    const ownerIds = owners
      .map((owner) => owner._id)
      .filter((id) => id !== user._id);

    if (ownerIds.length > 0) {
      fireAndForget(
        NotifyCollaboratorJoined(ownerIds, user.name, user.email),
        "collaborator joined notification",
      );
    }
  } catch (error) {
    Logging.Error(
      `[DMS] Failed to notify owners of new collaborator "${user._id}": ${String(error)}`,
    );
  }
}

/**
 * Run everything that must happen once an account has really joined a tenant:
 * the welcome and collaborator notifications, then the `USER_REGISTERED` hook.
 *
 * Shared by every entry point that registers a user — the DMS password signup,
 * a provider login consuming an invitation, and any module owning its own
 * registration flow (a SaaS transactional signup calls it once provisioning
 * committed) — so automations and notifications never depend on which door the
 * account came through.
 *
 * The hook is observational: registration is already complete when it runs, so
 * a failing subscriber is logged rather than allowed to fail the request and
 * strand the user without a valid retry token. The notifications run in the
 * background: this waits for the hook only, and logs a notification that fails.
 *
 * @param userModel Users model
 * @param user The registered account
 * @param tenantId Tenant the account joined
 */
export async function announceRegistration(
  userModel: UserModel,
  user: User,
  tenantId: string,
): Promise<void> {
  fireAndForget(
    notifyAccountCreation(userModel, user),
    "account creation notification",
  );

  try {
    await ExecuteHooks(Hook.USER_REGISTERED, {
      tenantId,
      userId: user._id,
      email: user.email,
      name: user.name,
    });
  } catch (error) {
    Logging.Error("[DMS] USER_REGISTERED hook failed:", error);
  }
}

/**
 * Stores a new sign-in of a user. The row holds no refresh token yet: issue one
 * with the returned id, then store it with `SessionModel.replaceRefreshToken`.
 *
 * @param sessionModel Sessions model
 * @param userId The user who signed in
 * @param userAgent Raw `User-Agent` header, which the browser, system and
 * device of the row are read from
 * @param ip Client address, stored as given
 * @returns The `_id` of the row, to pass as `sessionId` to
 * `generateAccessToken` and `generateRefreshToken`
 */
export async function createSession(
  sessionModel: SessionModel,
  userId: string,
  userAgent: string,
  ip: string,
): Promise<string> {
  const parsed = await ParseUserAgent(userAgent);
  const browser = [parsed.browserName, parsed.browserVersion]
    .filter(Boolean)
    .join(" ");
  const os = [parsed.osName, parsed.osVersion].filter(Boolean).join(" ");
  const deviceType = parsed.deviceType;

  const now = new Date();
  const ids = await sessionModel.insert({
    userId,
    userAgent: userAgent || "",
    ip: ip || "",
    browser: browser || "Unknown",
    os: os || "Unknown",
    deviceType,
    location: "",
    createdAt: now,
    lastActiveAt: now,
  });

  return ids[0];
}
