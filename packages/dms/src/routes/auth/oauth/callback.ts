import type { ClientOrigin } from "../../../utils";
import { assert } from "@antelopejs/interface-api-util";
import { announceRegistration } from "@antelopejs/interface-dms/auth";
import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { authSchema, validateFields } from "../../../validation";
import { consumeInvite, resolveValidInvite } from "../invite";
import { bindLoginProvider, challengeLink } from "../link-challenge";
import { type LoginOutcome, resolveLoginOutcome } from "../session-response";
import {
  getEnabledOAuthProvider,
  mustConfirmLink,
  resolveOAuthPolicy,
} from "./config";
import { resolveOAuthUser } from "./identity-resolution";
import { assertValidOAuthState } from "./state";
import { exchangeCodeForAccessToken } from "./token-exchange";

const HTTP_FORBIDDEN = 403;
const EMAIL_NOT_VERIFIED_MESSAGE = "error.oauth.email_not_verified";

/** One OAuth return trip. */
export interface OAuthCallbackInput {
  userModel: UserModel;
  sessionModel: SessionModel;
  providerId: string;
  body: unknown;
  userAgent: string;
  origin: ClientOrigin;
}

/**
 * Complete a provider round-trip and turn it into a login outcome.
 *
 * The account is resolved and the identity bound before any session is
 * issued, so an OAuth login lands on the same second-factor and workspace
 * checks as a password login. An invitation token travelling with the flow is
 * consumed too, here or, for an account with a second factor, once `verify2FA`
 * got its code, so accepting an invitation with a provider account grants the
 * same membership as accepting it with a password; it is validated against
 * the provider e-mail before any account is touched, so a mismatch leaves
 * nothing behind, and only a provider-verified e-mail may redeem one — the
 * same bar every other invitation-driven resolution sets, applied here even
 * for an already-linked account whose plain login skips that check. A provider
 * that signs in to an account that predates it is bound once a code from that
 * account came back, unless the invitation was emailed to its address; the
 * owner gets a security notification, like for the other credential changes.
 *
 * @param userModel Users model
 * @param sessionModel Sessions model
 * @param providerId Provider handling the callback
 * @param body Callback payload relayed by the browser-facing layer
 * @param userAgent Requesting user agent
 * @param origin Requesting address and country
 * @returns Session, two-factor challenge, or tenant assignment handover
 */
export async function oauthCallback({
  userModel,
  sessionModel,
  providerId,
  body,
  userAgent,
  origin,
}: OAuthCallbackInput): Promise<LoginOutcome> {
  const payload = validateFields(body, authSchema.oauthCallback);
  const enabled = getEnabledOAuthProvider(providerId);
  assertValidOAuthState(payload.state, payload.state_cookie, providerId);

  const accessToken = await exchangeCodeForAccessToken(enabled, payload.code);
  const identity = await enabled.provider.fetchIdentity(accessToken);

  if (payload.invite) {
    assert(
      identity.isEmailVerified,
      HTTP_FORBIDDEN,
      EMAIL_NOT_VERIFIED_MESSAGE,
    );
  }
  const resolvedInvite = payload.invite
    ? await resolveValidInvite(payload.invite, identity.email)
    : undefined;

  const { user, isRegistration, isFirstLink } = await resolveOAuthUser(
    userModel,
    {
      provider: providerId,
      identity,
      policy: resolveOAuthPolicy(),
      hasValidInvitation: Boolean(resolvedInvite),
      language: payload.language,
    },
  );

  const link = {
    provider: providerId,
    providerAccountId: identity.providerAccountId,
    email: identity.email,
    invite: payload.invite,
  };
  const hasReadAddress = resolvedInvite?.invite.isLinkEmailed === true;
  const joinsWithSecondFactor =
    !!resolvedInvite && user.twoFactorMethods?.length > 0;
  if (
    joinsWithSecondFactor ||
    (isFirstLink && !hasReadAddress && mustConfirmLink())
  )
    return challengeLink(user, link, isFirstLink === true);
  await bindLoginProvider(user, link, isRegistration);

  if (resolvedInvite) {
    await consumeInvite(userModel, user._id, resolvedInvite);
    if (isRegistration) {
      await announceRegistration(userModel, user, resolvedInvite.tenantId);
    }
  }

  return resolveLoginOutcome(
    sessionModel,
    user,
    userAgent,
    origin,
    resolvedInvite?.tenantId,
  );
}
