import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type User,
  UserExternalIdentityModel,
  type UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { hasFirstAdmin, inAddressTurn, SystemStateModel } from "../../../db";
import { generateAuthKey } from "../../../utils";
import { takeOverUnvalidatedAccount } from "../unvalidated-account";
import type { OAuthPolicy } from "./config";
import { decideOAuthResolution, type OAuthResolution } from "./linking-policy";
import type { ProviderIdentity } from "./providers";

const HTTP_FORBIDDEN = 403;
const HTTP_INTERNAL_ERROR = 500;
const PLATFORM_NOT_ONBOARDED_MESSAGE = "error.oauth.platform_not_onboarded";
const USER_NOT_CREATED_MESSAGE = "error.oauth.user_not_created";
const RESOLUTION_MISMATCH_MESSAGE = "error.oauth.resolution_mismatch";

const DEFAULT_LANGUAGE = "en";

export interface ResolvedOAuthUser {
  user: User;
  /**
   * Whether the account starts its life with this login — created outright, or
   * reclaimed from an unvalidated row. Drives the registration lifecycle.
   */
  isRegistration: boolean;
  /**
   * Whether the account was found by its address alone: the provider account
   * is not bound to it yet.
   */
  isFirstLink?: boolean;
}

export interface OAuthResolutionRequest {
  provider: string;
  identity: ProviderIdentity;
  policy: OAuthPolicy;
  /**
   * Whether an invitation was validated against the provider e-mail before the
   * account was touched.
   */
  hasValidInvitation: boolean;
  /**
   * Locale to stamp on a freshly created account.
   */
  language?: string;
}

async function findUserByIdentity(
  userModel: UserModel,
  provider: string,
  providerAccountId: string,
): Promise<User | undefined> {
  const identity = await GetModel(
    UserExternalIdentityModel,
  ).getByProviderAccount(provider, providerAccountId);

  if (!identity) {
    return undefined;
  }

  return userModel.get(identity.userId);
}

/**
 * Take over an unvalidated account an invitation was addressed to, as
 * {@link takeOverUnvalidatedAccount} does. The account keeps no password: the
 * provider signs the invitee in.
 */
export async function claimUnvalidatedAccount(
  userModel: UserModel,
  user: User,
  identity: ProviderIdentity,
  language: string,
): Promise<User> {
  user.name = identity.name;
  user.language = language;
  user.password = null;
  user.isValidated = true;
  await takeOverUnvalidatedAccount(userModel, user);
  return user;
}

/**
 * Whether the platform has its owner: the onboarding register marked it
 * onboarded, or gave the first admin their membership. The register creates
 * the owner only while no user exists, so an account created before it would
 * leave the platform with no owner.
 */
async function hasPlatformOwner(): Promise<boolean> {
  const systemState = await GetModel(SystemStateModel).getConfig();
  return systemState?.has_onboarded === true || hasFirstAdmin();
}

async function createOAuthUser(
  userModel: UserModel,
  email: string,
  identity: ProviderIdentity,
  language: string,
): Promise<User> {
  assert(
    await hasPlatformOwner(),
    HTTP_FORBIDDEN,
    PLATFORM_NOT_ONBOARDED_MESSAGE,
  );
  const now = new Date();
  const ids = await userModel.insert({
    createdAt: now,
    updatedAt: now,
    name: identity.name,
    email,
    password: null,
    authKey: generateAuthKey(),
    isValidated: true,
    owner: false,
    language,
  });

  const user = ids[0] ? await userModel.get(ids[0]) : undefined;
  assert(user, HTTP_INTERNAL_ERROR, USER_NOT_CREATED_MESSAGE);
  return user;
}

interface OAuthResolutionContext {
  userModel: UserModel;
  identity: ProviderIdentity;
  email: string;
  language: string;
  linkedUser?: User;
  sameEmailUser?: User;
}

type OAuthResolutionHandler = (
  context: OAuthResolutionContext,
) => ResolvedOAuthUser | Promise<ResolvedOAuthUser>;

/**
 * The account a decision names must exist — a mismatch would mean the policy
 * and the lookups disagree, and silently falling through to account creation
 * would duplicate a user.
 */
function requireResolvedUser(user: User | undefined): User {
  assert(user, HTTP_INTERNAL_ERROR, RESOLUTION_MISMATCH_MESSAGE);
  return user;
}

const RESOLUTION_HANDLERS: Record<OAuthResolution, OAuthResolutionHandler> = {
  "use-linked": (context) => ({
    user: requireResolvedUser(context.linkedUser),
    isRegistration: false,
  }),
  "link-existing": (context) => ({
    user: requireResolvedUser(context.sameEmailUser),
    isRegistration: false,
    isFirstLink: true,
  }),
  "claim-unvalidated": async (context) => ({
    user: await claimUnvalidatedAccount(
      context.userModel,
      requireResolvedUser(context.sameEmailUser),
      context.identity,
      context.language,
    ),
    isRegistration: true,
  }),
  create: async (context) => ({
    user: await createOAuthUser(
      context.userModel,
      context.email,
      context.identity,
      context.language,
    ),
    isRegistration: true,
  }),
};

/**
 * Map a provider identity onto a DMS account, applying the instance linking
 * policy (see `decideOAuthResolution` for the rules and their rationale).
 *
 * Two-factor authentication is untouched here: it gates the session issued
 * afterwards, exactly like a password login.
 *
 * @param userModel Users model
 * @param request Provider identity and the policy inputs applying to it
 * @returns The resolved account and whether this login registers it
 */
export async function resolveOAuthUser(
  userModel: UserModel,
  request: OAuthResolutionRequest,
): Promise<ResolvedOAuthUser> {
  const linkedUser = await findUserByIdentity(
    userModel,
    request.provider,
    request.identity.providerAccountId,
  );
  if (linkedUser) return resolveAccount(userModel, request, { linkedUser });
  const { email } = request.identity;
  return inAddressTurn(
    email,
    () => userModel.getByEmail(email.toLowerCase()),
    (sameEmailUser) => resolveAccount(userModel, request, { sameEmailUser }),
  );
}

async function resolveAccount(
  userModel: UserModel,
  request: OAuthResolutionRequest,
  {
    linkedUser,
    sameEmailUser,
  }: Pick<OAuthResolutionContext, "linkedUser" | "sameEmailUser">,
): Promise<ResolvedOAuthUser> {
  const { identity } = request;
  const email = identity.email.toLowerCase();

  const resolution = decideOAuthResolution(
    {
      hasLinkedAccount: Boolean(linkedUser),
      hasAccountWithSameEmail: Boolean(sameEmailUser),
      isSameEmailAccountValidated: Boolean(sameEmailUser?.isValidated),
      hasValidInvitation: request.hasValidInvitation,
    },
    identity,
    request.policy,
  );

  return RESOLUTION_HANDLERS[resolution]({
    userModel,
    identity,
    email,
    language: request.language || DEFAULT_LANGUAGE,
    linkedUser,
    sameEmailUser,
  });
}
