import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  SessionModel,
  type User,
  type UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { deletePersonalRows, revokeAgentAccess } from "../../hooks";
import { announceSignInsEnded } from "../../realtime";
import { generateAuthKey } from "../../utils";

/** What the earlier holder set on the account, but its address and workspaces. */
const NOTHING_KEPT = {
  avatar: null,
  timeZone: null,
  weekStart: null,
  timeFormat: null,
  dateFormat: null,
  lastActiveAt: null,
  validationToken: null,
  validationRequestedAt: null,
  forgotPasswordToken: null,
  forgotPasswordRequestedAt: null,
  twoFactorSecret: null,
  twoFactorPendingSecret: null,
  twoFactorTotpLastStep: null,
  twoFactorBackupCodesGeneratedAt: null,
  twoFactorBackupCodesSavedAt: null,
  twoFactorEmailCode: null,
  twoFactorEmailCodeRequestedAt: null,
} satisfies Partial<User>;

/**
 * Hands an unvalidated account to the person an invitation was addressed to,
 * by a password sign-up or a provider sign-in.
 *
 * Whoever created that row never proved they own the address, so all they left
 * on it is wiped rather than inherited: an outstanding recovery token, a live
 * session, a second factor, a bound provider account, an agent connection, a
 * pending email change, the devices it knows, notifications and profile. The
 * account keeps its workspaces. The caller sets the name, the language, the
 * password, the new one or none, and `isValidated`, true once the new holder
 * proved the address.
 *
 * The write order is deliberate with no transaction available: every access
 * goes first, so no failure window ever leaves the account validated while the
 * previous holder still has one. A failure in between leaves either the
 * untouched unvalidated account (minus those) or an account the invitee
 * re-enters through the same flow or password recovery: the previous holder
 * gains nothing in any window. What they opened between that and the write is
 * ended after it, when none of their credentials opens anything any more.
 *
 * @param account The row to write: its `_id`, and what the new holder sets
 */
export async function takeOverUnvalidatedAccount(
  userModel: UserModel,
  account: User,
): Promise<void> {
  const earlier = await userModel.get(account._id);
  await revokeAgentAccess(account._id);
  await GetModel(SessionModel).deleteByUserId(account._id);
  announceSignInsEnded(account._id);
  await deletePersonalRows(earlier ?? account);

  const now = new Date();
  Object.assign(account, NOTHING_KEPT, {
    authKey: generateAuthKey(),
    twoFactorMethods: [],
    twoFactorBackupCodes: [],
    passwordChangedAt: now,
    updatedAt: now,
  });
  await userModel.update(account);

  await GetModel(SessionModel).deleteByUserId(account._id);
  announceSignInsEnded(account._id);
  await revokeAgentAccess(account._id);
}
