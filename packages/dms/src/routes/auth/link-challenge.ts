import { linkExternalIdentity } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import * as z from "zod";
import { generateTwoFactorToken } from "../../implementations/dms-auth";
import { verifyUserToken } from "../../implementations/dms-auth/services";
import { notifyLoginMethodAdded, ownValue } from "../../utils";
import { OAUTH_PROVIDERS } from "./oauth/providers";
import { pickInitialTenantId } from "./pick-tenant";
import type { TwoFactorRequiredResponse } from "./types";

/** Codes emailed to the address, for an account that has no second factor. */
const ADDRESS_METHODS = ["email"];

const pendingLinkSchema = z.object({
  provider: z.string(),
  providerAccountId: z.string(),
  /** The address the provider verified, which the invitation was checked against. */
  email: z.string(),
  /** Token of the invitation the sign-in carried. */
  invite: z.string().optional(),
});

/** A provider account to bind once its challenge is answered. */
export type PendingLink = z.infer<typeof pendingLinkSchema>;

/**
 * Asks for a code from the account before a provider account signs in to it
 * for the first time, or accepts an invitation as an account with a second
 * factor: a code of that factor, or else one emailed to its address. The link
 * and the invitation travel in the signed challenge, and nothing is stored
 * before the answer.
 *
 * @param isFirstLink Whether the answer binds the provider, which it then names
 */
export async function challengeLink(
  user: User,
  link: PendingLink,
  isFirstLink: boolean,
): Promise<TwoFactorRequiredResponse> {
  const { token } = generateTwoFactorToken(
    (await pickInitialTenantId(user._id)) ?? "",
    user,
    { link },
  );
  return {
    requires_2fa: true,
    two_factor_token: token,
    methods: challengeMethods(user, link),
    link_provider: isFirstLink
      ? (ownValue(OAUTH_PROVIDERS, link.provider)?.displayName ?? link.provider)
      : undefined,
  };
}

/** The link a verified challenge carries, if it was issued for one. */
export function pendingLinkOf(token: string): PendingLink | undefined {
  return pendingLinkSchema.safeParse(verifyUserToken(token)?.link).data;
}

/** The methods that answer a challenge of `user`. */
export function challengeMethods(
  user: User,
  link: PendingLink | undefined,
): string[] {
  const enabled = user.twoFactorMethods ?? [];
  return enabled.length === 0 && link ? ADDRESS_METHODS : enabled;
}

/** Binds a provider account, and tells its owner when the binding is new. */
export async function bindLoginProvider(
  user: User,
  { provider, providerAccountId, email }: PendingLink,
  isRegistration = false,
): Promise<void> {
  const { wasCreated } = await linkExternalIdentity(user._id, {
    provider,
    providerAccountId,
    email,
  });
  if (!wasCreated || isRegistration) return;
  fireAndForget(
    notifyLoginMethodAdded(
      user._id,
      ownValue(OAUTH_PROVIDERS, provider)?.displayName ?? provider,
    ),
    "login method added notification",
  );
}
