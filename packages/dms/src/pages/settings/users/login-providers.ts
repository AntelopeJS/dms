import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { getExternalIdentities } from "@antelopejs/interface-dms/auth";
import {
  type User,
  UserExternalIdentityModel,
} from "@antelopejs/interface-dms/auth/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import {
  LOGIN_PROVIDER_LABELS,
  notifyLoginMethodRemoved,
  ownValue,
} from "../../../utils";
import { securitySchema } from "../../../validation";
import {
  type PasswordChangeContext,
  revokeOtherSessions,
  type SessionsRevokedResult,
} from "./account-credentials";
import { hasPassword } from "./current-password";
import { proveIdentity } from "./identity-proof";

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const DEFAULT_ICON = "i-ph-plugs-connected";

/** A provider account that signs in to the user's account. */
export interface LinkedLoginProvider {
  id: string;
  name: string;
  icon: string;
  /** The address the provider gave at the last sign-in. */
  email: string;
  linkedAt: Date;
  lastLoginAt: Date;
}

const providerOf = (id: string) => ownValue(LOGIN_PROVIDER_LABELS, id);

/** The provider accounts bound to the user, the oldest first. */
export async function listLoginProviders(
  user: User,
): Promise<LinkedLoginProvider[]> {
  const identities = await getExternalIdentities(user._id);
  return identities
    .map(({ _id, provider, email, createdAt, lastLoginAt }) => ({
      id: _id,
      name: providerOf(provider)?.displayName ?? provider,
      icon: providerOf(provider)?.icon ?? DEFAULT_ICON,
      email,
      linkedAt: createdAt,
      lastLoginAt,
    }))
    .sort((a, b) => a.linkedAt.getTime() - b.linkedAt.getTime());
}

/**
 * Unbinds a provider account, which no longer signs in, and signs out every
 * session but the caller's: any of them may have been opened with it. The last
 * provider of an account without a password stays, since nothing else signs
 * in to it.
 *
 * @param user The signed-in user
 * @param body `{ id }` and what {@link proveIdentity} asks for
 */
export async function unlinkLoginProvider(
  user: User,
  body: ReturnType<typeof securitySchema.unlinkProvider.parse>,
  context: PasswordChangeContext,
): Promise<SessionsRevokedResult> {
  const linked = await listLoginProviders(user);
  const identity = linked.find(({ id }) => id === body.id);
  assert(identity, HTTP_NOT_FOUND, "error.login_provider_not_found");
  assert(
    linked.length > 1 || (await hasPassword(user)),
    HTTP_CONFLICT,
    "error.last_login_method",
  );
  await proveIdentity(context.userModel, user, body);
  await GetModel(UserExternalIdentityModel).delete(identity.id);
  const revoked = await revokeOtherSessions(user, context);
  fireAndForget(
    notifyLoginMethodRemoved(user._id, identity.name),
    "login method removed notification",
  );
  return revoked;
}
