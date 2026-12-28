import { assert } from "@antelopejs/interface-api-util";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { generateGoogleQR, generateUrl } from "2fa";
import {
  notifyBackupCodesRegenerated,
  notifyTwoFactorDisabled,
  notifyTwoFactorEnabled,
  acceptEmailCode,
  assertEmailCodeNotRateLimited,
  isEmailCodeExpired,
  matchingTotpStep,
  sendNewEmailCode,
  type TwoFactorMethod,
  type UserChanges,
  verifyTwoFactorCode,
  writeUser,
} from "../../../utils";
import { inTwoFactorTurn } from "../../../db";
import { authSchema, securitySchema } from "../../../validation";
import {
  assertSecondFactor,
  canEmailProof,
  isCodeOfAny,
  methodsOf,
  proveIdentity,
  provesByEmailedCode,
} from "./identity-proof";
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

/**
 * Whoever adds a method to an account that has one gives a code of a method it
 * has, and whoever replaces one gives a code of that method, as its removal
 * asks: a new method signs in as well as the old one.
 */
async function assertMayAddMethod(
  user: User,
  method: TwoFactorMethod,
  proof: AddMethodBody,
  userModel: UserModel,
): Promise<void> {
  const enabled = methodsOf(user);
  await proveIdentity(
    userModel,
    user,
    proof,
    enabled.includes(method) ? [method] : enabled,
  );
}

/**
 * Stores a pending TOTP secret until the user proves their app holds it.
 *
 * @param user The signed-in user
 * @param body What {@link proveIdentity} asks for
 * @param userModel Model the user is written to
 * @returns The key, its otpauth URL and a locally rendered QR code
 */
export async function startTotpSetup(
  user: User,
  body: AddMethodBody,
  userModel: UserModel,
): Promise<TotpSetup> {
  await assertMayAddMethod(user, "totp", body, userModel);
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

/** The account as stored, read again inside the turn that changes its methods. */
async function storedUser(userModel: UserModel, user: User): Promise<User> {
  const stored = await userModel.get(user._id);
  assert(stored, HTTP_UNAUTHORIZED, "error.session_expired");
  return stored;
}

/** Turns a method on. The first one, or a user left without codes, gets a fresh set. */
async function enableMethod(
  userModel: UserModel,
  user: User,
  method: TwoFactorMethod,
  enrolled: UserChanges = {},
): Promise<string[] | undefined> {
  const issued = await inTwoFactorTurn(
    user._id,
    async () => methodEnabledFor(await storedUser(userModel, user), method),
    async (enabling) => {
      await writeUser(userModel, user, { ...enabling.changes, ...enrolled });
      return enabling;
    },
  );
  return issued.backupCodes;
}

function methodEnabledFor(
  user: User,
  method: TwoFactorMethod,
): IssuedBackupCodes {
  const twoFactorMethods = [...new Set([...methodsOf(user), method])];
  const isFirstMethod = twoFactorMethods.length === 1;
  const hasNoCodes = (user.twoFactorBackupCodes || []).length === 0;
  const issued: IssuedBackupCodes =
    isFirstMethod || hasNoCodes ? issueBackupCodes() : { changes: {} };
  return {
    ...issued,
    changes: {
      ...issued.changes,
      twoFactorMethods,
      twoFactorPendingSecret: null,
    },
  };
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
  const { twoFactorPendingSecret: secret } = user;
  assert(secret, HTTP_BAD_REQUEST, "error.totp_not_setup");
  const step = matchingTotpStep(secret, code);
  assert(step !== undefined, HTTP_UNAUTHORIZED, "error.invalid_2fa_code");
  const backupCodes = await enableMethod(userModel, user, "totp", {
    twoFactorSecret: secret,
    twoFactorTotpLastStep: step,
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
 * and asking for another one waits out the resend limit. An account with
 * neither a password nor a method proves itself with that same code.
 *
 * @param user The signed-in user
 * @param body What {@link proveIdentity} asks for
 * @param userModel Model the user is written to
 */
export async function startEmailSetup(
  user: User,
  body: AddMethodBody,
  userModel: UserModel,
): Promise<SuccessResult> {
  const needsCode = !isEmailSetupPending(user) || isEmailCodeExpired(user);

  if (needsCode) assertEmailCodeNotRateLimited(user);
  if (!(await provesByEmailedCode(user)))
    await assertMayAddMethod(user, "email", body, userModel);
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
  await assertSecondFactor(user, () => acceptEmailCode(userModel, user, code));
  const backupCodes = await enableMethod(userModel, user, "email");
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
  await inTwoFactorTurn(
    user._id,
    async () => methodsOf(await storedUser(userModel, user)),
    (enabled) => {
      const methods = enabled.filter((entry) => entry !== method);
      return writeUser(userModel, user, {
        ...(methods.length === 0 && NO_TWO_FACTOR),
        ...(method === "totp" && { twoFactorSecret: null }),
        twoFactorMethods: methods,
      });
    },
  );
  fireAndForget(
    notifyTwoFactorDisabled(user._id, method),
    "two-factor disabled notification",
  );
  return { success: true };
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
    isCodeOfAny(methodsOf(user), userModel, user, code),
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
 * method, again for its pending setup, or for an account whose only proof is
 * its address.
 *
 * @param user The signed-in user
 * @param userModel Model the user is written to
 */
export async function requestTwoFactorEmailCode(
  user: User,
  userModel: UserModel,
): Promise<SuccessResult> {
  assert(
    isEmailSetupPending(user) || (await canEmailProof(user)),
    HTTP_BAD_REQUEST,
    "error.2fa_email_not_enabled",
  );
  await sendNewEmailCode(userModel, user);
  return { success: true };
}
