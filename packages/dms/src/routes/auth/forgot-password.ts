import { GetModel } from "@antelopejs/interface-database-decorators";
import { sendEmailForgotEmail } from "@antelopejs/interface-dms/auth";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { getAuthConfig } from "../../config";
import { SignInAttemptsModel } from "../../db/models";
import { writeUser } from "../../utils";
import { authSchema } from "../../validation";
import { generateResetCode, hasLiveResetCode } from "./reset-code";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/**
 * Reset emails an address gets a minute apart within a day. While a code
 * lives, the next ones wait an hour, or less when it would expire meanwhile.
 */
const QUICK_EMAILS_PER_DAY = 5;

/**
 * Takes the right to email the account its reset code now. When several requests
 * ask at once, one gets it.
 */
async function claimResetEmail(
  user: User,
  now: Date,
  halfLife: number,
): Promise<boolean> {
  const { _id: userId, email } = user;
  const attempts = GetModel(SignInAttemptsModel);
  const sent = await attempts.latestResetEmails(
    userId,
    email,
    QUICK_EMAILS_PER_DAY,
  );
  const age = (index: number) =>
    now.getTime() - (sent[index]?.createdAt.getTime() ?? 0);
  const wait =
    age(QUICK_EMAILS_PER_DAY - 1) < DAY_MS &&
    hasLiveResetCode(user, now.getTime())
      ? Math.max(MINUTE_MS, Math.min(HOUR_MS, halfLife))
      : MINUTE_MS;
  if (age(0) < wait) return false;
  return attempts.claimResetEmail(userId, email, sent[0]?._id, now);
}

/**
 * Emails the account's reset code. Anyone may ask for any address, so a
 * request never replaces a code the owner may be typing: it sends the same
 * one again, until half of its lifetime is gone.
 */
export async function forgotPassword(
  userModel: UserModel,
  body: ReturnType<typeof authSchema.forgot.parse>,
): Promise<void> {
  const user = await userModel.getByEmail(body.email);
  const now = new Date();
  if (!user) return;
  const halfLife = getAuthConfig().passwordRecoverTokenLifetime / 2;
  if (!(await claimResetEmail(user, now, halfLife))) return;

  if (!hasLiveResetCode(user, now.getTime(), halfLife)) {
    await writeUser(userModel, user, {
      forgotPasswordToken: generateResetCode(),
      forgotPasswordRequestedAt: now,
    });
  }

  fireAndForget(
    sendEmailForgotEmail(user),
    `password reset email to "${user.email}"`,
  );
}
