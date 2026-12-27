import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  isObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { expect } from "chai";
import { z } from "zod";
import { UserNotificationsModel } from "../../db/models";
import type { MethodEnabledResult } from "../../pages/account";
import type { RegisteredUser } from "./auth";
import { lastRenderedEmail } from "./emails";
import { createClient } from "./http";

/** The two-factor routes of the Security page. */
export const TWO_FACTOR = pageRoutePath(
  "/settings/user/security",
  "/two-factor",
);
export const TWO_FACTOR_EMAIL_TEMPLATE = "EmailTwoFactor";

export const MethodEnabledBody = z.object({
  success: z.literal(true),
  backupCodes: z.array(z.string()).optional(),
}) satisfies z.ZodType<MethodEnabledResult>;

const HTTP_UNAUTHORIZED = 401;
const WRONG_BACKUP_CODE = "WRONG000";
const RATE_LIMIT_MS = 60 * 1000;
const LOCKOUT_TITLE = "$dms.notifications.messages.two_factor_lockout.title";
const NOTIFICATION_WAIT_MS = 5 * 1000;
const POLL_INTERVAL_MS = 50;

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function lastEmailedCode(): Promise<string> {
  const email = await lastRenderedEmail(TWO_FACTOR_EMAIL_TEMPLATE);
  const props = email?.props;
  if (!props || !isObject(props) || !("verificationCode" in props))
    throw new Error("No two-factor code was sent");
  const { verificationCode } = props;
  if (!isString(verificationCode))
    throw new Error("No two-factor code was sent");
  return verificationCode;
}

export async function signIn(user: RegisteredUser): Promise<string> {
  const response = await createClient().post<{
    requires_2fa: boolean;
    two_factor_token: string;
  }>("/api/auth/login", {
    email: user.email,
    password: user.password,
  });
  expect(response.data.requires_2fa, JSON.stringify(response.data)).to.equal(
    true,
  );
  return response.data.two_factor_token;
}

export function verify(token: string, method: string, code: string) {
  return createClient().post("/api/auth/verify-2fa", { token, code, method });
}

export async function tryWrongCodes(
  token: string,
  count: number,
): Promise<void> {
  for (let attempt = 0; attempt < count; attempt++) {
    const refused = await verify(token, "backup", WRONG_BACKUP_CODE);
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_UNAUTHORIZED,
    );
  }
}

export async function lockoutNotifications(userId: string): Promise<number> {
  const deadline = Date.now() + NOTIFICATION_WAIT_MS;
  for (;;) {
    const notifications = await GetModel(UserNotificationsModel).getByUserId(
      userId,
    );
    const count = notifications.filter(
      (notification) => notification.title === LOCKOUT_TITLE,
    ).length;
    if (count > 0 || Date.now() > deadline) return count;
    await sleep(POLL_INTERVAL_MS);
  }
}

export async function storedUser(userId: string): Promise<User> {
  const user = await GetModel(UserModel).get(userId);
  if (!user) throw new Error(`No user ${userId}`);
  return user;
}

export async function allowNextEmailCode(userId: string): Promise<void> {
  const user = await storedUser(userId);
  user.twoFactorEmailCodeRequestedAt = new Date(Date.now() - RATE_LIMIT_MS);
  await GetModel(UserModel).update(user);
}
