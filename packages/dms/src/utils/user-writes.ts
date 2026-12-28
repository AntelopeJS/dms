import { fromPlainData } from "@antelopejs/interface-database-decorators";
import { User, UserModel } from "@antelopejs/interface-dms/auth/db";

/** The columns of an account a handler may set. */
export type UserChanges = Partial<
  Omit<User, "_id" | "setHashAsync" | "testHashAsync">
>;

/** Ends the password reset an account may have under way. */
export const NO_PASSWORD_RESET = {
  forgotPasswordToken: null,
  forgotPasswordRequestedAt: null,
} satisfies UserChanges;

/**
 * Sets `changes` on `user` and writes those columns alone: `user` was read
 * earlier, so the rest of it may be out of date by now. A password is hashed
 * off the event loop.
 *
 * @param userModel Model the account is written through
 * @param user The account, updated in place
 * @param changes The columns to write
 */
export async function writeUser(
  userModel: UserModel,
  user: User,
  { password, ...changes }: UserChanges,
): Promise<void> {
  Object.assign(user, changes);
  if (password === undefined) {
    await userModel.update(user._id, changes);
    return;
  }
  await user.setHashAsync("password", password);
  const { _internal } = UserModel.toDatabase(user);
  await userModel.update(user._id, fromPlainData(changes, User, _internal));
}
