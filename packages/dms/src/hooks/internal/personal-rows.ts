import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type User,
  UserExternalIdentityModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  DeleteFile,
  IsFileNotFoundError,
} from "@antelopejs/interface-file-storage";
import {
  MemberAiCredentialModel,
  SignInAttemptsModel,
  UserEmailChangesModel,
  UserKnownDevicesModel,
  UserNotificationPreferencesModel,
  UserNotificationsModel,
} from "../../db";

/** Deletes the avatar file. One already gone was deleted before a stop. */
async function deleteAvatar({ avatar }: Pick<User, "avatar">): Promise<void> {
  if (!avatar?.key) return;
  try {
    await DeleteFile(avatar.key);
  } catch (error) {
    if (!IsFileNotFoundError(error)) throw error;
  }
}

/**
 * Deletes every row keyed on the account but its own, its memberships and its
 * sessions, and its avatar file: what one person did with the account, whoever
 * has it next. The caller ends the sessions first.
 */
export async function deletePersonalRows(
  user: Pick<User, "_id" | "avatar">,
): Promise<void> {
  await GetModel(UserNotificationsModel).purgeUser(user._id);
  await GetModel(UserNotificationPreferencesModel).purgeUser(user._id);
  await GetModel(UserKnownDevicesModel).purgeUser(user._id);
  await GetModel(SignInAttemptsModel).purgeUser(user._id);
  await GetModel(UserEmailChangesModel).purgeUser(user._id);
  await GetModel(UserExternalIdentityModel).deleteByUserId(user._id);
  await GetModel(MemberAiCredentialModel).delete(user._id);
  await deleteAvatar(user);
}
