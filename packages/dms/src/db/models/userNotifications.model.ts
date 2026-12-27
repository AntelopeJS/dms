import { createHash, randomUUID } from "node:crypto";
import {
  BasicDataModel,
  type IndexKey,
} from "@antelopejs/interface-database-decorators";
import type {
  NotificationData,
  NotificationTone,
} from "@antelopejs/interface-dms/notifications/types";
import { runInBatches } from "../../utils/run-in-batches/index";
import { UserNotification, userNotificationsTableName } from "../tables";
import type { NavBadgeCount } from "@antelopejs/interface-dms/component";
import type { Tone } from "@antelopejs/interface-dms/base/types/tone";
import { combineNavBadgeCounts } from "@antelopejs/interface-dms/page/internal/nav-badges";
import { resolveNotificationTone } from "../../utils/notification-tones";
import {
  applyFeedFilter,
  type NotificationFeedFilter,
} from "./notification-feed-filter";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";

const SHARED_GROUP_UPDATE_BATCH_SIZE = 10;

/**
 * One notification to store. Six of its ten fields are required strings,
 * several of them adjacent, where a swap at a call site read as a valid call.
 */
export interface NewUserNotification {
  userId: string;
  icon: string;
  title: string;
  description: string;
  categoryId: string;
  subjectId: string;
  linkTo?: string;
  groupId?: string;
  params?: Record<string, string | number>;
  tone?: NotificationTone;
  /** Fixed row id, set only by an idempotent delivery, which the row records. */
  id?: string;
  /**
   * Fixed row id the duplicate guard derives from the content and the time.
   * Unlike `id`, the row stays an ordinary notification: deleting it removes it.
   */
  duplicateId?: string;
}

/** What a user's visible feed holds, for the inbox search and filters. */
export interface UserNotificationFacets {
  /** Message keys (without `$`) of the stored titles and descriptions. */
  messageKeys: string[];
  /** The category / subject pairs with at least one notification. */
  subjects: { categoryId: string; subjectId: string }[];
}

/** Read and unread totals of a user's visible feed. */
export interface UserNotificationCounts {
  all: number;
  unread: number;
  /**
   * The tone of the most important unread notification, which the unread
   * badge takes (whole feed only); absent when nothing is unread.
   */
  unreadTone?: Tone;
}

/** How many of a user's unread notifications store one tone. */
interface UnreadToneCount {
  tone: NotificationTone | null;
  count: number;
}

/** What a "mark all as read" pass changed, and the handle that undoes it. */
export interface MarkAllAsReadResult {
  /** Reopens the pass through `undoMarkAllAsRead`; null when nothing changed. */
  batchId: string | null;
  ids: string[];
}

/** Maps a delivery onto the row to store for one recipient. */
export function buildNewUserNotification(
  userId: string,
  data: NotificationData,
  groupId?: string,
): NewUserNotification {
  return {
    userId,
    icon: data.icon,
    title: data.title,
    description: data.description,
    categoryId: data.subject.category.id,
    subjectId: data.subject.id,
    linkTo: data.linkTo,
    groupId,
    params: data.params,
    tone: data.tone,
  };
}

function isReceiptOf(existing: UserNotification, userId: string): boolean {
  return existing.isIdempotent === true && existing.userId === userId;
}

function visibleInstance(row: UserNotification): UserNotification[] {
  const instance = UserNotificationsModel.fromDatabase(row);
  return instance ? [instance] : [];
}

export class UserNotificationsModel extends BasicDataModel(
  UserNotification,
  userNotificationsTableName,
) {
  /** Returns visible notifications; dismissed keyed rows remain durable receipts. */
  async get(id: string): Promise<UserNotification | undefined> {
    const row = await super.get(id);
    return row?.isDismissed ? undefined : row;
  }

  /** Lists visible rows only. */
  async getAll(): Promise<UserNotification[]> {
    const rows = await this.table
      .filter((row) => row.key("isDismissed").ne(true))
      .run();
    return rows.flatMap((row) => visibleInstance(row));
  }

  /** Queries visible rows by index. */
  async getBy(
    index: Extract<keyof UserNotification, string>,
    ...keys: IndexKey[]
  ): Promise<UserNotification[]> {
    const rows = await this.table
      .getAll(keys.length === 1 ? keys[0] : keys, index)
      .filter((row) => row.key("isDismissed").ne(true))
      .run();
    return rows.flatMap((row) => visibleInstance(row));
  }

  private visibleFeed(userId: string) {
    return this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("isDismissed").ne(true));
  }

  private unreadFeed(userId: string) {
    return this.visibleFeed(userId).filter((row) =>
      row.key("isRead").eq(false),
    );
  }

  /** Lists a user's feed, newest first; `unreadOnly` narrows it to unread rows. */
  async getByUserId(
    userId: string,
    limit?: number,
    offset?: number,
    unreadOnly = false,
  ): Promise<UserNotification[]> {
    const feed = unreadOnly
      ? this.unreadFeed(userId)
      : this.visibleFeed(userId);
    let query = feed.orderBy("createdAt", "desc");

    if (limit !== undefined && offset !== undefined) {
      query = query.slice(offset, offset + limit);
    }

    return query
      .run()
      .then((results) =>
        results
          .map((r) => UserNotificationsModel.fromDatabase(r))
          .filter((n): n is UserNotification => n !== undefined),
      );
  }

  /** Totals behind the All and Unread tabs of the inbox. */
  async countFeed(userId: string): Promise<UserNotificationCounts> {
    const [all, unread] = await Promise.all([
      this.countVisible(userId),
      this.countUnread(userId),
    ]);
    return { all, unread };
  }

  /**
   * One page of the inbox, newest first, narrowed by `filter` (read state,
   * category, subject, search). Every query starts from the user index.
   */
  async getFeedPage(
    userId: string,
    filter: NotificationFeedFilter,
    limit: number,
    offset: number,
  ): Promise<UserNotification[]> {
    const rows = await applyFeedFilter(this.visibleFeed(userId), filter)
      .orderBy("createdAt", "desc")
      .slice(offset, limit)
      .run();
    return rows
      .map((row) => UserNotificationsModel.fromDatabase(row))
      .filter((row): row is UserNotification => row !== undefined);
  }

  /** The All and Unread totals of the feed `filter` narrows, its read state aside. */
  async countFilteredFeed(
    userId: string,
    filter: NotificationFeedFilter,
  ): Promise<UserNotificationCounts> {
    const narrowed: NotificationFeedFilter = {
      ...filter,
      readState: undefined,
    };
    const [all, unread] = await Promise.all([
      applyFeedFilter(this.visibleFeed(userId), narrowed).count().run(),
      applyFeedFilter(this.unreadFeed(userId), narrowed).count().run(),
    ]);
    return { all, unread };
  }

  /** The message keys and category / subject pairs of the user's visible feed. */
  async getFeedFacets(userId: string): Promise<UserNotificationFacets> {
    const kinds = await this.visibleFeed(userId)
      .pluck("title", "description", "categoryId", "subjectId")
      .distinct()
      .run();
    const messageKeys = [
      ...new Set(
        kinds.flatMap(({ title, description }) => [title, description]),
      ),
    ]
      .filter((value) => isString(value) && value.startsWith("$"))
      .map((value) => value.slice(1))
      .sort();
    const subjects = new Map(
      kinds
        .filter(({ categoryId, subjectId }) => categoryId && subjectId)
        .map(({ categoryId, subjectId }) => [
          JSON.stringify([categoryId, subjectId]),
          { categoryId, subjectId },
        ]),
    );
    return { messageKeys, subjects: [...subjects.values()] };
  }

  async getUnreadByUserId(
    userId: string,
    limit?: number,
  ): Promise<UserNotification[]> {
    let query = this.unreadFeed(userId).orderBy("createdAt", "desc");

    if (limit) {
      query = query.slice(0, limit);
    }

    return query
      .run()
      .then((results) =>
        results
          .map((r) => UserNotificationsModel.fromDatabase(r))
          .filter((n): n is UserNotification => n !== undefined),
      );
  }

  async getBySubject(
    categoryId: string,
    subjectId: string,
  ): Promise<UserNotification[]> {
    return this.table
      .filter((row) => row.key("categoryId").eq(categoryId))
      .filter((row) => row.key("isDismissed").ne(true))
      .filter((row) => row.key("subjectId").eq(subjectId))
      .run()
      .then((results) =>
        results
          .map((r) => UserNotificationsModel.fromDatabase(r))
          .filter((n): n is UserNotification => n !== undefined),
      );
  }

  /**
   * The user's visible notifications with this title created after `since`
   * whose params hold every value of `match`, newest first. Lets a sender
   * fold a new event into the row an earlier one of the same kind left.
   */
  async findMatching(
    userId: string,
    title: string,
    match: Record<string, string | number>,
    since: Date,
  ): Promise<UserNotification[]> {
    let feed = this.visibleFeed(userId)
      .filter((row) => row.key("createdAt").gt(since))
      .filter((row) => row.key("title").eq(title));
    for (const [key, value] of Object.entries(match)) {
      feed = feed.filter((row) => row.key("params").key(key).eq(value));
    }
    const rows = await feed.orderBy("createdAt", "desc").run();
    return rows
      .map((row) => UserNotificationsModel.fromDatabase(row))
      .filter((row): row is UserNotification => row !== undefined);
  }

  async countVisible(userId: string): Promise<number> {
    return this.visibleFeed(userId).count().run();
  }

  async countUnread(userId: string): Promise<number> {
    return this.unreadFeed(userId).count().run();
  }

  /**
   * What the unread badge shows, on the Notifications entry of the menu and
   * on the header bell: how many notifications are unread, in the tone of the
   * most important of them, as the inbox draws it. One query: the unread rows
   * are counted per stored tone.
   */
  async unreadBadge(userId: string): Promise<NavBadgeCount> {
    const perTone: UnreadToneCount[] = await this.unreadFeed(userId)
      .group("tone", (rows, tone) => ({ tone, count: rows.count() }))
      .run();
    return combineNavBadgeCounts(
      perTone.map(({ tone, count }) => ({
        count,
        tone: resolveNotificationTone(tone, false),
      })),
    );
  }

  /** The whole feed's totals, with the tone of its unread badge. */
  async countFeedWithUnreadTone(
    userId: string,
  ): Promise<UserNotificationCounts> {
    const [all, unread] = await Promise.all([
      this.visibleFeed(userId).count().run(),
      this.unreadBadge(userId),
    ]);
    return unread.tone
      ? { all, unread: unread.count, unreadTone: unread.tone }
      : { all, unread: unread.count };
  }

  async markAsRead(id: string): Promise<void> {
    await this.setReadState(id, true);
  }

  /** Puts a notification back in the unread list; a shared copy reopens for its whole group. */
  async markAsUnread(id: string): Promise<void> {
    await this.setReadState(id, false);
  }

  private async setReadState(id: string, isRead: boolean): Promise<void> {
    const notification = await this.get(id);
    if (!notification) return;

    if (notification.groupId) {
      await this.setSharedGroupReadState(notification.groupId, isRead);
      return;
    }

    await this.table
      .get(id)
      .update({
        isRead,
        readBatchId: null,
        updatedAt: new Date(),
      })
      .run();
  }

  /**
   * The copies other users hold of the user's shared notifications among
   * `ids`, by user: reading one reads them all.
   */
  async copiesOfOthers(
    userId: string,
    ids: string[],
  ): Promise<Map<string, string[]>> {
    const copies = new Map<string, string[]>();
    if (ids.length === 0) return copies;
    const own = await this.table
      .getAll(ids)
      .filter((row) => row.key("isDismissed").ne(true))
      .filter((row) => row.key("groupId").ne(null))
      .pluck("groupId")
      .run();
    const groupIds = [...new Set(own.flatMap(({ groupId }) => groupId ?? []))];
    if (groupIds.length === 0) return copies;
    const rows = await this.table
      .getAll(groupIds, "groupId")
      .filter((row) => row.key("userId").ne(userId))
      .filter((row) => row.key("isDismissed").ne(true))
      .pluck("_id", "userId")
      .run();
    for (const row of rows)
      copies.set(row.userId, [...(copies.get(row.userId) ?? []), row._id]);
    return copies;
  }

  async markSharedGroupAsRead(groupId: string): Promise<void> {
    await this.setSharedGroupReadState(groupId, true);
  }

  private async setSharedGroupReadState(
    groupId: string,
    isRead: boolean,
  ): Promise<void> {
    await this.table
      .getAll(groupId, "groupId")
      .filter((row) => row.key("isDismissed").ne(true))
      .filter((row) => row.key("isRead").eq(!isRead))
      .update({
        isRead,
        readBatchId: null,
        updatedAt: new Date(),
      })
      .run();
  }

  /**
   * Undoes one "mark all as read" pass: reopens the user's notifications it
   * read that nothing has changed since, a shared copy for its whole group.
   * Returns the ids of the user's rows reopened.
   */
  async undoMarkAllAsRead(userId: string, batchId: string): Promise<string[]> {
    const batch = () =>
      this.visibleFeed(userId)
        .filter((row) => row.key("readBatchId").eq(batchId))
        .filter((row) => row.key("isRead").eq(true));
    const rows = await batch().run();
    if (rows.length === 0) return [];

    await batch()
      .update({ isRead: false, readBatchId: null, updatedAt: new Date() })
      .run();
    const groupIds = [
      ...new Set(
        rows
          .map((row) => row.groupId)
          .filter((id): id is string => id !== null && id !== undefined),
      ),
    ];
    await runInBatches(groupIds, SHARED_GROUP_UPDATE_BATCH_SIZE, (groupId) =>
      this.setSharedGroupReadState(groupId, false),
    );
    return rows.map((row) => row._id);
  }

  /**
   * Marks every unread notification of a user read, or only those `filter`
   * keeps. Returns their ids and the batch id that `undoMarkAllAsRead` takes.
   */
  async markAllAsRead(
    userId: string,
    filter: NotificationFeedFilter = {},
  ): Promise<MarkAllAsReadResult> {
    const notifications = await applyFeedFilter(
      this.unreadFeed(userId),
      filter,
    ).run();

    if (notifications.length === 0) {
      return { batchId: null, ids: [] };
    }
    const batchId = randomUUID();

    const uniqueGroupIds = [
      ...new Set(
        notifications
          .map((n) => n.groupId)
          .filter((id): id is string => id !== null && id !== undefined),
      ),
    ];

    await applyFeedFilter(this.unreadFeed(userId), filter)
      .update({
        isRead: true,
        readBatchId: batchId,
        updatedAt: new Date(),
      })
      .run();

    await runInBatches(
      uniqueGroupIds,
      SHARED_GROUP_UPDATE_BATCH_SIZE,
      (groupId) => this.markSharedGroupAsRead(groupId),
    );

    return { batchId, ids: notifications.map((n) => n._id) };
  }

  /** Retains keyed notifications as receipts so dismissal cannot undo deduplication. */
  async delete(id: string): Promise<number> {
    const row = await this.get(id);
    if (!row) return 0;
    if (!row.isIdempotent) return super.delete(id);
    return this.table.get(id).update({ isDismissed: true }).run();
  }

  /** Deletes every notification of a user, or only those `filter` keeps, and returns the ids of the visible ones. */
  async deleteAll(
    userId: string,
    filter: NotificationFeedFilter = {},
  ): Promise<string[]> {
    const deleted = await applyFeedFilter(this.visibleFeed(userId), filter)
      .pluck("_id")
      .run();
    await applyFeedFilter(this.table.getAll(userId, "userId"), filter)
      .filter((row) => row.key("isIdempotent").eq(true))
      .update({ isDismissed: true })
      .run();
    await applyFeedFilter(this.table.getAll(userId, "userId"), filter)
      .filter((row) => row.key("isIdempotent").ne(true))
      .delete()
      .run();
    return deleted.map(({ _id }) => _id);
  }

  /**
   * Removes every row of a user, the dismissed receipts included: what
   * `deleteAll` keeps to block a repeat delivery has no one left to protect
   * once the account is gone.
   */
  async purgeUser(userId: string): Promise<void> {
    await this.table.getAll(userId, "userId").delete().run();
  }

  /**
   * Inserts a delivery under the duplicate guard's id, returning undefined
   * when an identical copy holds that id already. The database refuses the
   * second insert, so two instances sending together store one row.
   */
  async createUnlessDuplicate(
    notification: NewUserNotification,
    duplicateId: string,
  ): Promise<UserNotification | undefined> {
    try {
      return await this.create({ ...notification, duplicateId });
    } catch (error) {
      const existing = await this.table.get(duplicateId).run();
      if (!existing) throw error;
      return undefined;
    }
  }

  /**
   * Atomically inserts a delivery, returning undefined when the recipient
   * already holds a receipt for the key. The first delivery stored under a
   * key wins: a later send under the same key, whatever its content, is
   * "already created", as an outbox retry or a second instance expects.
   */
  async createIdempotently(
    userId: string,
    data: NotificationData,
    key: string,
    groupId?: string,
  ): Promise<UserNotification | undefined> {
    const id = `notification:${createHash("sha256")
      .update(JSON.stringify([key, userId]))
      .digest("hex")}`;
    try {
      return await this.create({
        ...buildNewUserNotification(userId, data, groupId),
        id,
      });
    } catch (error) {
      const existing = await this.table.get(id).run();
      if (!existing || !isReceiptOf(existing, userId)) throw error;
      return undefined;
    }
  }

  async create({
    userId,
    icon,
    title,
    description,
    categoryId,
    subjectId,
    linkTo,
    groupId,
    params,
    tone,
    id,
    duplicateId,
  }: NewUserNotification): Promise<UserNotification> {
    const notification: Partial<UserNotification> = {
      userId,
      icon,
      title,
      description,
      linkTo: linkTo || null,
      params: params || null,
      isRead: false,
      categoryId,
      subjectId,
      groupId: groupId || null,
      tone: tone ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (id !== undefined) {
      notification._id = id;
      notification.isIdempotent = true;
    } else if (duplicateId !== undefined) {
      notification._id = duplicateId;
    }

    const [createdId] = await this.table.insert(notification).run();
    const created = UserNotificationsModel.fromDatabase({
      ...notification,
      _id: createdId,
    });

    if (!created) {
      throw new Error("Failed to create notification");
    }

    return created;
  }
}
