import { randomUUID } from "node:crypto";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  signUserToken,
  verifyUserToken,
} from "../../implementations/dms-auth/services";

const DEVICE_TOKEN_PURPOSE = "device";
const DEVICE_TOKEN_LIFETIME_S = 180 * 24 * 60 * 60;

/** Which password of the account a device proved: a new one forgets it. */
function passwordStamp(user: User): number {
  return user.passwordChangedAt?.getTime() ?? 0;
}

/**
 * A token that marks a device as one that signed in to the account. It opens
 * nothing: a sign-in that carries it is counted apart from the tries of
 * devices the account does not know. It holds until the password changes, and
 * 180 days at most.
 */
export function issueDeviceToken(user: User): string {
  return signUserToken(
    user,
    {
      purpose: DEVICE_TOKEN_PURPOSE,
      jti: randomUUID(),
      passwordStamp: passwordStamp(user),
    },
    DEVICE_TOKEN_LIFETIME_S,
  );
}

function deviceIdOf(token: string, user: User): string | undefined {
  const claims = verifyUserToken(token);
  return claims?.purpose === DEVICE_TOKEN_PURPOSE &&
    claims.id === user._id &&
    claims.passwordStamp === passwordStamp(user) &&
    isString(claims.jti)
    ? claims.jti
    : undefined;
}

/** The device one of `tokens` marks for `user`, if any of them does. */
export function knownDevice(
  user: User | undefined,
  tokens: readonly string[] = [],
): string | undefined {
  if (!user) return undefined;
  for (const token of tokens) {
    const deviceId = deviceIdOf(token, user);
    if (deviceId !== undefined) return deviceId;
  }
  return undefined;
}
