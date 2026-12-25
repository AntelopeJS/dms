import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type User,
  UserExternalIdentityModel,
  type UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { revokeAgentAccess } from "../../hooks";
import { generateAuthKey } from "../../utils";

/**
 * Hands an unvalidated account to the person an invitation was addressed to,
 * by a password sign-up or a provider sign-in.
 *
 * Whoever created that row never proved they own the address, so every
 * credential it carries is wiped rather than inherited: an outstanding
 * recovery token, a live session, a second factor, a bound provider account or
 * an agent connection. The caller sets the password, the new one or none, and
 * `isValidated`, true once the new holder proved the address.
 *
 * The write order is deliberate with no transaction available: bindings and
 * agent connections go first, so no failure window ever leaves the account
 * validated while the previous holder is still linked. A failure in between
 * leaves either the untouched unvalidated account (minus those) or an account
 * the invitee re-enters through the same flow or password recovery: the
 * previous holder gains nothing in any window.
 *
 * @param account The row to write: its `_id`, and what the new holder sets
 */
export async function takeOverUnvalidatedAccount(
  userModel: UserModel,
  account: User,
): Promise<void> {
  await GetModel(UserExternalIdentityModel).deleteByUserId(account._id);
  await revokeAgentAccess(account._id);

  account.authKey = generateAuthKey();
  account.validationToken = null;
  account.validationRequestedAt = null;
  account.forgotPasswordToken = null;
  account.forgotPasswordRequestedAt = null;
  account.twoFactorMethods = [];
  account.twoFactorSecret = null;
  account.twoFactorPendingSecret = null;
  account.twoFactorBackupCodes = [];
  account.twoFactorEmailCode = null;
  account.twoFactorEmailCodeRequestedAt = null;
  account.updatedAt = new Date();

  await userModel.update(account);
}
