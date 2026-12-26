import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { generateGoogleQR, generateUrl } from "2fa";
import { SignInAttemptsModel } from "../../../db/models";
import {
  claimAccountTry,
  TWO_FACTOR_TRIES,
  warnOfTwoFactorLockout,
} from "../../../hooks";
import {
  notifyBackupCodesRegenerated,
  notifyTwoFactorDisabled,
  notifyTwoFactorEnabled,
  acceptEmailCode,
  acceptTotpCode,
  assertEmailCodeNotRateLimited,
  assertTwoFactorMethod,
  isEmailCodeExpired,
  sendNewEmailCode,
  type TwoFactorMethod,
  type UserChanges,
  verifyTwoFactorCode,
  writeUser,
} from "../../../utils";
import { authSchema, securitySchema } from "../../../validation";
import { assertCurrentPasswordIfSet } from "./current-password";
import {
  BACKUP_CODE_COUNT,
  DMS_ISSUER,
  generateBackupCodes,
  generateTotpSecret,
} from "./profile-helpers";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const QR_MODULE_SIZE = 6;

const QR_MARGIN = 3;
const OTP_AUTH_SECRET_PARAM = "secret";

/** Two-factor state of the signed-in user, without any secret. */
export interface TwoFactorStatus {
  methods: string[];
  hasBackupCodes: boolean;
  backupCodesLeft: number;
  backupCodesTotal: number;
  backupCodesGeneratedAt: Date | null;
  backupCodesSavedAt: Date | null;
}

/** What the authenticator setup dialog needs to enrol an app. */
export interface TotpSetup {
  /** Base32 key an authenticator app accepts when typed by hand. */
  manualKey: string;
  otpAuthUrl: string;
  /** PNG data URL rendered by this server: the key never reaches a third party. */
  qrCode: string;
}

/** Result of turning a method on; codes only when a new set was issued. */
export interface MethodEnabledResult {
  success: true;
  backupCodes?: string[];
}

export interface BackupCodesResult {
  backupCodes: string[];
}

export interface SuccessResult {
  success: true;
}

const methodsOf = (user: User): string[] => user.twoFactorMethods || [];

/**
 * @param user The signed-in user
 * @returns Enabled methods and backup-code bookkeeping
 */
export function getTwoFactorStatus(user: User): TwoFactorStatus {
  const backupCodesLeft = (user.twoFactorBackupCodes || []).length;
  return {
    methods: methodsOf(user),
    hasBackupCodes: backupCodesLeft > 0,
    backupCodesLeft,
    backupCodesTotal: BACKUP_CODE_COUNT,
    backupCodesGeneratedAt: user.twoFactorBackupCodesGeneratedAt ?? null,
    backupCodesSavedAt: user.twoFactorBackupCodesSavedAt ?? null,
  };
}

function renderQrCode(user: User, secret: string): Promise<string> {
  return new Promise((resolve, reject) => {
    generateGoogleQR(
      DMS_ISSUER,
      user.email,
      secret,
      { size: QR_MODULE_SIZE, margin: QR_MARGIN },
      (error, dataUrl) => (error ? reject(error) : resolve(dataUrl)),
    );
  });
}

type AddMethodBody = ReturnType<typeof securitySchema.addTwoFactorMethod.parse>;

async function assertMayAddMethod(
  user: User,
  { currentPassword }: AddMethodBody,
  userModel: UserModel,
): Promise<void> {
  await assertCurrentPasswordIfSet(userModel, user, currentPassword);
}

/**
 * Stores a pending TOTP secret until the user proves their app holds it.
 *
 * @param user The signed-in user
 * @param body `{ currentPassword }`, unless the account has no password
 * @param userModel Model the user is written to
 * @returns The key, its otpauth URL and a locally rendered QR code
 */
export async function startTotpSetup(
  user: User,
  body: AddMethodBody,
  userModel: UserModel,
): Promise<TotpSetup> {
  await assertMayAddMethod(user, body, userModel);
  const secret = await generateTotpSecret();
  const otpAuthUrl = generateUrl(DMS_ISSUER, user.email, secret);
  await writeUser(userModel, user, { twoFactorPendingSecret: secret });
  return {
    manualKey:
      new URL(otpAuthUrl).searchParams.get(OTP_AUTH_SECRET_PARAM) ?? secret,
    otpAuthUrl,
    qrCode: await renderQrCode(user, secret),
  };
}

/** Backup codes to show the user once, and what the account stores of them. */
interface IssuedBackupCodes {
  backupCodes?: string[];
  changes: UserChanges;
}

function issueBackupCodes(): Required<IssuedBackupCodes> {
  const { plaintext, hashed } = generateBackupCodes();
  return {
    backupCodes: plaintext,
    changes: {
      twoFactorBackupCodes: hashed,
      twoFactorBackupCodesGeneratedAt: new Date(),
      twoFactorBackupCodesSavedAt: null,
    },
  };
}

/** The first method, or a user left without codes, gets a fresh set. */
function enableMethod(user: User, method: TwoFactorMethod): IssuedBackupCodes {
  const twoFactorMethods = [...new Set([...methodsOf(user), method])];
  const isFirstMethod = twoFactorMethods.length === 1;
  const hasNoCodes = (user.twoFactorBackupCodes || []).length === 0;
  const issued: IssuedBackupCodes =
    isFirstMethod || hasNoCodes ? issueBackupCodes() : { changes: {} };
  return { ...issued, changes: { ...issued.changes, twoFactorMethods } };
}

/**
 * @param user The signed-in user
 * @param body `{ code }` read from the authenticator app
 * @param userModel Model the user is written to
 * @returns Success, with backup codes when a new set was issued
 */
export async function confirmTotpSetup(
  user: User,
  body: ReturnType<typeof authSchema.confirmTotp.parse>,
  userModel: UserModel,
): Promise<MethodEnabledResult> {
  const { code } = body;
  assert(user.twoFactorPendingSecret, HTTP_BAD_REQUEST, "error.totp_not_setup");
  assert(
    await acceptTotpCode(userModel, user, user.twoFactorPendingSecret, code),
    HTTP_UNAUTHORIZED,
    "error.invalid_2fa_code",
  );
  const { backupCodes, changes } = enableMethod(user, "totp");
  await writeUser(userModel, user, {
    ...changes,
    twoFactorSecret: user.twoFactorPendingSecret,
    twoFactorPendingSecret: null,
  });
  fireAndForget(
    notifyTwoFactorEnabled(user._id, "totp"),
    "two-factor enabled notification",
  );
  return { success: true, backupCodes };
}

const isEmailSetupPending = (user: User): boolean =>
  !methodsOf(user).includes("email") && !!user.twoFactorEmailCode;

/**
 * Emails a code to the account address; the method turns on only once that
 * code comes back, so a mistyped address cannot lock the user out. A setup
 * reopened while its code is still valid sends none: that code still works,
 * and asking for another one waits out the resend limit.
 *
 * @param user The signed-in user
 * @param body `{ currentPassword }`, unless the account has no password
 * @param userModel Model the user is written to
 */
export async function startEmailSetup(
  user: User,
  body: AddMethodBody,
  userModel: UserModel,
): Promise<SuccessResult> {
  const needsCode = !isEmailSetupPending(user) || isEmailCodeExpired(user);

  if (needsCode) assertEmailCodeNotRateLimited(user);
  await assertMayAddMethod(user, body, userModel);
  if (needsCode) await sendNewEmailCode(userModel, user);
  return { success: true };
}

/**
 * @param user The signed-in user
 * @param body `{ code }` received at the account address
 * @param userModel Model the user is written to
 * @returns Success, with backup codes when a new set was issued
 */
export async function confirmEmailSetup(
  user: User,
  body: ReturnType<typeof authSchema.confirmEmailMethod.parse>,
  userModel: UserModel,
): Promise<MethodEnabledResult> {
  const { code } = body;
  assert(
    user.twoFactorEmailCode && !isEmailCodeExpired(user),
    HTTP_BAD_REQUEST,
    "error.2fa_code_expired",
  );
  assert(
    await acceptEmailCode(userModel, user, code),
    HTTP_UNAUTHORIZED,
    "error.invalid_2fa_code",
  );
  const { backupCodes, changes } = enableMethod(user, "email");
  await writeUser(userModel, user, changes);
  fireAndForget(
    notifyTwoFactorEnabled(user._id, "email"),
    "two-factor enabled notification",
  );
  return { success: true, backupCodes };
}

/** What an account without a method left keeps of its two-factor data: nothing. */
const NO_TWO_FACTOR = {
  twoFactorBackupCodes: [],
  twoFactorBackupCodesGeneratedAt: null,
  twoFactorBackupCodesSavedAt: null,
  twoFactorEmailCode: null,
  twoFactorEmailCodeRequestedAt: null,
} satisfies UserChanges;

/**
 * Checks the code that proves a signed-in user holds a second factor. It counts
 * with the codes given at sign-in: past the account's budget every code is
 * refused with 429, and the wrong code that fills it warns the owner. A right
 * code forgets the count.
 *
 * @param isRight Checks the code, once a try is left for it
 */
async function assertSecondFactor(
  user: User,
  isRight: () => Promise<boolean>,
  now = new Date(),
): Promise<void> {
  const tries = await claimAccountTry(user._id, TWO_FACTOR_TRIES, now);
  const isAccepted = await isRight();
  if (!isAccepted && tries >= TWO_FACTOR_TRIES.limit) {
    fireAndForget(
      warnOfTwoFactorLockout(user._id, now),
      "two-factor lockout notification",
    );
  }
  assert(isAccepted, HTTP_UNAUTHORIZED, "error.invalid_2fa_code");
  await GetModel(SignInAttemptsModel).forgetAccountTries(
    user._id,
    TWO_FACTOR_TRIES.kind,
  );
}

/**
 * Removes one method after a code from that same method proves possession.
 *
 * @param user The signed-in user
 * @param body `{ method, code }`
 * @param userModel Model the user is written to
 */
export async function disableTwoFactorMethod(
  user: User,
  body: ReturnType<typeof authSchema.disableTwoFactor.parse>,
  userModel: UserModel,
): Promise<SuccessResult> {
  const { method, code } = body;
  await assertSecondFactor(user, () =>
    verifyTwoFactorCode(userModel, user, method, code),
  );
  const methods = methodsOf(user).filter((entry) => entry !== method);
  await writeUser(userModel, user, {
    ...(methods.length === 0 && NO_TWO_FACTOR),
    ...(method === "totp" && { twoFactorSecret: null }),
    twoFactorMethods: methods,
  });
  fireAndForget(
    notifyTwoFactorDisabled(user._id, method),
    "two-factor disabled notification",
  );
  return { success: true };
}

async function isValidCodeForAnyMethod(
  userModel: UserModel,
  user: User,
  code: string,
): Promise<boolean> {
  for (const method of methodsOf(user)) {
    assertTwoFactorMethod(method);
    if (await verifyTwoFactorCode(userModel, user, method, code)) return true;
  }
  return false;
}

/**
 * Replaces every backup code; the previous ones stop working at once.
 *
 * @param user The signed-in user
 * @param body `{ code }` from any enabled method
 * @param userModel Model the user is written to
 * @returns The new codes, in clear, shown to the user once
 */
export async function regenerateBackupCodes(
  user: User,
  body: ReturnType<typeof authSchema.regenerateBackup.parse>,
  userModel: UserModel,
): Promise<BackupCodesResult> {
  const { code } = body;
  assert(methodsOf(user).length > 0, HTTP_BAD_REQUEST, "error.2fa_not_enabled");
  await assertSecondFactor(user, () =>
    isValidCodeForAnyMethod(userModel, user, code),
  );
  const previousCount = user.twoFactorBackupCodes?.length ?? 0;
  const { backupCodes, changes } = issueBackupCodes();
  await writeUser(userModel, user, changes);
  fireAndForget(
    notifyBackupCodesRegenerated(user._id, previousCount),
    "backup codes regenerated notification",
  );
  return { backupCodes };
}

/**
 * Records that the user kept the current codes (downloaded, copied or
 * acknowledged), which clears the "not saved" warning.
 *
 * @param user The signed-in user
 * @param userModel Model the user is written to
 * @returns The refreshed two-factor status
 */
export async function markBackupCodesSaved(
  user: User,
  userModel: UserModel,
): Promise<TwoFactorStatus> {
  assert(
    (user.twoFactorBackupCodes || []).length > 0,
    HTTP_BAD_REQUEST,
    "error.no_backup_codes",
  );
  await writeUser(userModel, user, { twoFactorBackupCodesSavedAt: new Date() });
  return getTwoFactorStatus(user);
}

/**
 * Emails a one-time code, at most once per rate-limit window: for the email
 * method, or again for its pending setup.
 *
 * @param user The signed-in user
 * @param userModel Model the user is written to
 */
export async function requestTwoFactorEmailCode(
  user: User,
  userModel: UserModel,
): Promise<SuccessResult> {
  assert(
    methodsOf(user).includes("email") || isEmailSetupPending(user),
    HTTP_BAD_REQUEST,
    "error.2fa_email_not_enabled",
  );
  await sendNewEmailCode(userModel, user);
  return { success: true };
}
