import { assert } from "@antelopejs/interface-api-util";
import {
  type SessionModel,
  User,
  type UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { clearFailedPasswords, recordFailedPassword } from "../../hooks";
import { rememberProvenPassword } from "../../pages/account";
import type { ClientOrigin } from "../../utils";
import { authSchema } from "../../validation";
import { takeLoginTry } from "../../utils";
import { knownDevice } from "./device-token";
import { upgradePasswordHash } from "./password-hash-upgrade";
import { joinThroughInvite, resolveInviteOfAccount } from "./invite";
import { type LoginOutcome, resolveLoginOutcome } from "./session-response";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

const HTTP_UNAUTHORIZED = 401;
const INVALID_CREDENTIALS_MESSAGE = "error.invalid_credentials";

/**
 * Signs in with a password. `invite` is the token of an invitation the account
 * accepts by signing in; an account with a second factor joins only once
 * `verify2FA` receives that token again with the code.
 */
export async function login(
  userModel: UserModel,
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.login.parse>,
  userAgent: string,
  origin: ClientOrigin,
): Promise<LoginOutcome> {
  const { email, password, invite, device_tokens: deviceTokens } = body;
  const normalizedEmail = email.toLowerCase();
  const user = await userModel.getByEmail(normalizedEmail);
  const endCount = takeLoginTry({
    email: normalizedEmail,
    ip: origin.ip,
    deviceId: knownDevice(user, deviceTokens),
  });
  const isPasswordValid = await (user ?? new User()).testHashAsync(
    "password",
    password,
  );

  assert(user, HTTP_UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE);
  fireAndForget(
    isPasswordValid
      ? clearFailedPasswords(user._id)
      : recordFailedPassword(user),
    "failed password bookkeeping",
  );
  assert(isPasswordValid, HTTP_UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE);
  endCount();
  rememberProvenPassword(user);
  fireAndForget(
    upgradePasswordHash(userModel, user, password),
    "password hash upgrade",
  );

  if (!invite)
    return resolveLoginOutcome(sessionModel, user, userAgent, origin);
  const resolved = await resolveInviteOfAccount(invite, user);
  if (user.twoFactorMethods?.length > 0)
    return resolveLoginOutcome(sessionModel, user, userAgent, origin);
  const member = await joinThroughInvite(userModel, user, resolved);
  return resolveLoginOutcome(
    sessionModel,
    member,
    userAgent,
    origin,
    resolved.tenantId,
  );
}
