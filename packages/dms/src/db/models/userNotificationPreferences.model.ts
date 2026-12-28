import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { getRegisteredSubjects } from "../../utils/notification-registry/index";
import {
  UserNotificationPreferences,
  userNotificationPreferencesTableName,
} from "../tables";
import { isObject } from "@antelopejs/interface-dms/utils/internal/type-check";

const buildDefaultPreferences =
  (): UserNotificationPreferences["preferences"] => {
    const subjects = getRegisteredSubjects();
    const preferences: Record<string, boolean> = {};

    for (const subject of subjects) {
      const key = `${subject.category.id}:${subject.id}`;
      preferences[key] = true;
    }

    return preferences;
  };

export class UserNotificationPreferencesModel extends BasicDataModel(
  UserNotificationPreferences,
  userNotificationPreferencesTableName,
) {
  async getByUserId(
    userId: string,
  ): Promise<UserNotificationPreferences | undefined> {
    const result = await this.table
      .getAll(userId, "userId")
      .nth(0)
      .default(undefined)
      .run();

    if (!result) {
      return undefined;
    }

    return UserNotificationPreferencesModel.fromDatabase(result);
  }

  /** The valid stored preferences among `userIds`, by user. */
  async storedByUserIds(
    userIds: string[],
  ): Promise<Map<string, Record<string, boolean>>> {
    const rows = await this.table.getAll(userIds, "userId").run();
    return new Map(
      rows
        .filter((row) => isObject(row.preferences))
        .map((row) => [row.userId, row.preferences]),
    );
  }

  /** Removes the preferences of a user whose account is deleted. */
  async purgeUser(userId: string): Promise<void> {
    await this.table.getAll(userId, "userId").delete().run();
  }

  /**
   * Creates a user's preferences, keyed by the user id so concurrent first
   * reads collide on the primary key instead of each inserting a row: the
   * loser reads back the winner's.
   */
  async createDefault(userId: string): Promise<UserNotificationPreferences> {
    let insertError: unknown;
    try {
      await this.table
        .insert({
          _id: userId,
          userId,
          preferences: buildDefaultPreferences(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .run();
    } catch (error) {
      insertError = error;
    }

    const created = await this.get(userId);

    if (!created) {
      throw (
        insertError ?? new Error("Failed to create notification preferences")
      );
    }

    return created;
  }

  async updatePreferences(
    userId: string,
    preferences: Record<string, boolean>,
  ): Promise<Record<string, boolean>> {
    await this.table
      .getAll(userId, "userId")
      .update({
        preferences,
        updatedAt: new Date(),
      })
      .run();

    return preferences;
  }

  /**
   * Applies a partial map on top of the stored preferences in one database
   * update, so switches saved concurrently each keep their own change.
   */
  async mergePreferences(
    userId: string,
    changes: Record<string, boolean>,
  ): Promise<Record<string, boolean>> {
    await this.getOrCreatePreferences(userId);
    await this.table
      .getAll(userId, "userId")
      .update((row) => ({
        preferences: row.key("preferences").merge(changes),
        updatedAt: new Date(),
      }))
      .run();

    const stored = await this.getByUserId(userId);
    return stored?.preferences ?? changes;
  }

  async getOrCreatePreferences(
    userId: string,
  ): Promise<UserNotificationPreferences> {
    const existing = await this.getByUserId(userId);

    const hasValidPreferences =
      existing &&
      isObject(existing.preferences) &&
      existing.preferences !== null;

    if (hasValidPreferences) {
      return existing;
    }

    if (existing) {
      const defaultPreferences = buildDefaultPreferences();
      await this.updatePreferences(userId, defaultPreferences);

      existing.preferences = defaultPreferences;
      return existing;
    }

    return await this.createDefault(userId);
  }
}
