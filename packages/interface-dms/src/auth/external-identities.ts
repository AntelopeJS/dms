import { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  buildExternalIdentityId,
  type UserExternalIdentity,
  UserExternalIdentityModel,
} from "./db";

const HTTP_CONFLICT = 409;

const IDENTITY_ALREADY_LINKED_MESSAGE = "error.oauth.identity_already_linked";

/** The provider account {@link linkExternalIdentity} binds to a user. */
export interface ExternalIdentityInput {
  /** Provider identifier, as declared in the instance OAuth configuration. */
  provider: string;
  /**
   * Immutable account identifier on the provider side. Never the e-mail: users
   * change their provider e-mail without changing account.
   */
  providerAccountId: string;
  /**
   * E-mail the provider reported, stored in lowercase. No account is ever
   * looked up by it.
   */
  email: string;
}

/** What {@link linkExternalIdentity} did. */
export interface ExternalIdentityLinkResult {
  /** False when the account was already bound to this user, whose last login is refreshed. */
  wasCreated: boolean;
}

function assertIdentityOwnedBy(
  identity: UserExternalIdentity,
  userId: string,
): void {
  if (identity.userId !== userId) {
    throw new HTTPResult(HTTP_CONFLICT, IDENTITY_ALREADY_LINKED_MESSAGE);
  }
}

/**
 * Bind an external login identity (GitHub, Google, ...) to a user.
 *
 * Idempotent for the owning user: re-linking the same provider account only
 * refreshes its last login. Binding an account already owned by another user
 * throws 409 — a provider account is a single-user credential. Uniqueness is
 * enforced by the row's deterministic primary key, so two concurrent bindings
 * of the same provider account collide instead of duplicating; the loser
 * re-reads and either refreshes or gets the 409.
 *
 * Scoped to authentication. Provider connections powering product features
 * (repository access, deployments) keep their own storage and must never be
 * derived from these rows.
 *
 * It checks neither the e-mail nor who owns the provider account, so the caller
 * proves both first.
 *
 * @param userId Owning user
 * @param identity Provider account to bind
 * @returns Whether the binding was created by this call, as opposed to an
 *          existing one being refreshed
 * @throws HTTPResult 409 (`error.oauth.identity_already_linked`) when the
 *         provider account is bound to another user
 */
export async function linkExternalIdentity(
  userId: string,
  identity: ExternalIdentityInput,
): Promise<ExternalIdentityLinkResult> {
  const model = GetModel(UserExternalIdentityModel);
  const id = buildExternalIdentityId(
    identity.provider,
    identity.providerAccountId,
  );
  const email = identity.email.toLowerCase();
  const now = new Date();

  const existing = await model.get(id);
  if (existing) {
    assertIdentityOwnedBy(existing, userId);
    await model.update(id, { email, lastLoginAt: now });
    return { wasCreated: false };
  }

  try {
    await model.insert({
      _id: id,
      userId,
      provider: identity.provider,
      providerAccountId: identity.providerAccountId,
      email,
      createdAt: now,
      lastLoginAt: now,
    });
    return { wasCreated: true };
  } catch (insertError) {
    const raced = await model.get(id);
    if (!raced) throw insertError;
    assertIdentityOwnedBy(raced, userId);
    await model.update(id, { email, lastLoginAt: now });
    return { wasCreated: false };
  }
}

/**
 * List the external login identities bound to a user.
 *
 * @param userId Owning user
 * @returns Bound identities, empty when the user only signs in with a password
 */
export function getExternalIdentities(
  userId: string,
): Promise<UserExternalIdentity[]> {
  return GetModel(UserExternalIdentityModel).getByUserId(userId);
}
