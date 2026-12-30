import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  isObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { generateCode } from "2fa";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { UserNotificationsModel } from "../../db/models";
import type { MethodEnabledResult } from "../../pages/account";
import { totpStepAt } from "../../utils";
import type { RegisteredUser } from "./auth";
import { lastRenderedEmail } from "./emails";
import { createClient } from "./http";
import { parseBody } from "./parse-body";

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

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const TOTP_STEP_MS = 30 * 1000;
const TOTP_SAFE_MARGIN_MS = 3 * 1000;
const TOTP_BOUNDARY_OVERSHOOT_MS = 50;
const WRONG_BACKUP_CODE = "WRONG000";
const RATE_LIMIT_MS = 60 * 1000;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE32_BITS = 5;
const BYTE_BITS = 8;
const LOCKOUT_TITLE = "$dms.notifications.messages.two_factor_lockout.title";
const NOTIFICATION_WAIT_MS = 5 * 1000;
const POLL_INTERVAL_MS = 50;

/** The key an authenticator app reads from the base32 `manualKey` it is typed. */
export function keyOfManualKey(manualKey: string): string {
  const bits = Array.from({ length: manualKey.length }, (_, at) =>
    BASE32_ALPHABET.indexOf(manualKey.charAt(at))
      .toString(2)
      .padStart(BASE32_BITS, "0"),
  ).join("");
  const bytes: number[] = [];
  for (let at = 0; at + BYTE_BITS <= bits.length; at += BYTE_BITS) {
    bytes.push(Number.parseInt(bits.slice(at, at + BYTE_BITS), 2));
  }
  return Buffer.from(bytes).toString("utf8");
}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The code the app shows now, or the next one when this step is about to end. */
export async function currentTotpCode(secret: string): Promise<string> {
  const leftInStep = TOTP_STEP_MS - (Date.now() % TOTP_STEP_MS);
  if (leftInStep < TOTP_SAFE_MARGIN_MS) {
    await sleep(leftInStep + TOTP_BOUNDARY_OVERSHOOT_MS);
  }
  return generateCode(secret, totpStepAt(Date.now()));
}

interface EnabledTotp {
  secret: string;
  code: string;
  backupCodes: string[];
}

export async function enableTotp(
  client: AxiosInstance,
  user: RegisteredUser,
): Promise<EnabledTotp> {
  const setup = await client.post<{ manualKey: string }>(
    `${TWO_FACTOR}/enable-totp`,
    {
      currentPassword: user.password,
    },
  );
  expect(setup.status, JSON.stringify(setup.data)).to.equal(HTTP_OK);
  const secret = keyOfManualKey(setup.data.manualKey);
  const code = await currentTotpCode(secret);
  const confirmed = await client.post(`${TWO_FACTOR}/confirm-totp`, { code });
  expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(HTTP_OK);
  const { backupCodes } = parseBody(MethodEnabledBody, confirmed);
  if (!backupCodes) throw new Error("Confirming TOTP issued no backup codes");
  return { secret, code, backupCodes };
}

export async function enableEmailTwoFactor(
  client: AxiosInstance,
  currentPassword: string,
): Promise<string[]> {
  const enabled = await client.post(`${TWO_FACTOR}/enable-email`, {
    currentPassword,
  });
  expect(enabled.status, JSON.stringify(enabled.data)).to.equal(HTTP_OK);
  const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
    code: await lastEmailedCode(),
  });
  expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(HTTP_OK);
  return parseBody(MethodEnabledBody, confirmed).backupCodes ?? [];
}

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
