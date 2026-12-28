import { createHash, randomUUID } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import type {
  DeliveryOptions,
  NotificationCategoryInfo,
  NotificationEmailChannelInfo,
  NotificationData,
  NotificationSubjectInfo,
  ReadScope,
  RoleSendOptions,
} from "@antelopejs/interface-dms/notifications/types";
import { internal as interfaceInternal } from "@antelopejs/interface-dms/notifications/internal";
import {
  type NewUserNotification,
  UserNotificationPreferencesModel,
  type UserNotificationCounts,
  UserNotificationsModel,
  buildNewUserNotification,
  receiptId,
} from "../../db/models";
import { userIdsHoldingAnyRole } from "../../db";
import type { UserNotification } from "../../db/tables";
import { getRealtimeBroker, buildUserNotificationTopic } from "../../realtime";
import { runInBatches } from "../../utils/run-in-batches/index";
import { sharedRead } from "../../utils/shared-reads/index";
import {
  categoryRegistry,
  emailChannelSlot,
  isEmailOn,
  isSubjectLocked,
  subjectRegistry,
} from "../../utils/notification-registry/index";
import {
  DUPLICATE_WINDOW_MS,
  duplicateIds,
  isStoredPastWindow,
  isWithinDuplicateWindow,
} from "./delivery-dedupe";
import { hasNotificationTitle } from "./delivery-guard";

export * from "../../utils/notification-registry/index";

const NOTIFICATION_NEW_EVENT = "notification:new";
const NOTIFICATION_READ_EVENT = "notification:read";
const NOTIFICATION_ALL_READ_EVENT = "notification:all-read";
const NOTIFICATION_UNREAD_EVENT = "notification:unread";
const NOTIFICATION_SEND_BATCH_SIZE = 20;
const NOTIFICATION_RECIPIENT_PAGE_SIZE = 500;

function buildGroupId(readScope: ReadScope, key?: string): string | undefined {
  if (readScope !== "shared") return undefined;
  return key === undefined
    ? randomUUID()
    : `notification-group:${createHash("sha256").update(key).digest("hex")}`;
}

type NotificationEventPayload =
  | { ids: string[]; counts?: UserNotificationCounts }
  | { counts: UserNotificationCounts }
  | { notification: UserNotification };

async function publishNotificationEvent(
  userId: string,
  type: string,
  payload?: NotificationEventPayload,
): Promise<void> {
  try {
    await getRealtimeBroker().publish({
      topic: buildUserNotificationTopic(userId),
      type,
      payload,
      ts: Date.now(),
    });
  } catch (error) {
    Logging.Warn("Notifications: realtime publish failed", error);
  }
}

/**
 * Tells the tabs of the other users who hold a copy of these shared
 * notifications: one read state serves them all. Each tab asks for its own
 * counts, so users with none open cost no count.
 */
async function publishToOtherHolders(
  userId: string,
  type: string,
  ids: string[],
): Promise<void> {
  const copies = await GetModel(UserNotificationsModel).copiesOfOthers(
    userId,
    ids,
  );
  await Promise.all(
    [...copies].map(([holder, held]) =>
      publishNotificationEvent(holder, type, { ids: held }),
    ),
  );
}

/**
 * Tells the user's open tabs these notifications are read, or gone, with the
 * whole feed's counts after it (`countFeedWithUnreadTone`): each tab takes its
 * badge from the event instead of asking for it.
 */
export async function publishNotificationsRead(
  userId: string,
  ids: string[],
  counts: UserNotificationCounts,
): Promise<void> {
  await publishNotificationEvent(userId, NOTIFICATION_READ_EVENT, {
    ids,
    counts,
  });
  await publishToOtherHolders(userId, NOTIFICATION_READ_EVENT, ids);
}

/** Tells the user's open tabs these notifications are unread again, with the feed's counts after it. */
export async function publishNotificationsUnread(
  userId: string,
  ids: string[],
  counts: UserNotificationCounts,
): Promise<void> {
  await publishNotificationEvent(userId, NOTIFICATION_UNREAD_EVENT, {
    ids,
    counts,
  });
  await publishToOtherHolders(userId, NOTIFICATION_UNREAD_EVENT, ids);
}

/** Refuses a notification without a title, which would store an empty row. */
function isDeliverable(data: NotificationData, recipient: string): boolean {
  if (hasNotificationTitle(data)) return true;
  Logging.Error(
    `[DMS] Notification without a title not delivered (subject "${data.subject?.id}", recipient ${recipient})`,
  );
  return false;
}

/**
 * Stores a delivery unless the same notification (recipient, title,
 * description, params, link, category, subject, tone and icon) reached this
 * user within the duplicate window: in the window before, or in this one,
 * where the database refuses the second row. A copy stored past the end of its
 * window is sent again in the next one, where the database refuses it in turn
 * if another copy was sent there.
 */
async function storeUnlessDuplicate(
  userId: string,
  data: NotificationData,
  groupId?: string,
): Promise<UserNotification | undefined> {
  const notificationsModel = GetModel(UserNotificationsModel);
  const now = new Date();
  const ids = duplicateIds(userId, data, now);
  const previous = await notificationsModel.get(ids.previous);
  const created =
    previous && isWithinDuplicateWindow(previous.createdAt, now)
      ? undefined
      : await notificationsModel.createUnlessDuplicate(
          buildNewUserNotification(userId, data, groupId),
          ids.current,
        );
  if (!created) {
    Logging.Debug(
      `[DMS] Notification "${data.title}" to "${userId}" skipped: the same one was sent less than ${DUPLICATE_WINDOW_MS / 1000}s ago`,
    );
  } else if (isStoredPastWindow(now, new Date())) {
    await notificationsModel.delete(created._id);
    return storeUnlessDuplicate(userId, data, groupId);
  }
  return created;
}

/** How one delivery is stored. */
interface StoreOptions {
  groupId?: string;
  idempotencyKey?: string;
  /** Drop a repeat within the duplicate window. */
  dedupe: boolean;
}

async function store(
  userId: string,
  data: NotificationData,
  { groupId, idempotencyKey, dedupe }: StoreOptions,
): Promise<UserNotification | undefined> {
  const notificationsModel = GetModel(UserNotificationsModel);
  if (idempotencyKey !== undefined) {
    return notificationsModel.createIdempotently(
      userId,
      data,
      idempotencyKey,
      groupId,
    );
  }
  if (dedupe) return storeUnlessDuplicate(userId, data, groupId);
  return notificationsModel.create(
    buildNewUserNotification(userId, data, groupId),
  );
}

/**
 * The deliveries a page of recipients still needs: one who holds the
 * notification already, under the key or within the duplicate window, has none.
 */
async function missingDeliveries(
  userIds: string[],
  data: NotificationData,
  { groupId, idempotencyKey, dedupe }: StoreOptions,
  now: Date,
): Promise<NewUserNotification[]> {
  const notificationsModel = GetModel(UserNotificationsModel);
  const deliveries = userIds.map((userId) =>
    buildNewUserNotification(userId, data, groupId),
  );
  if (idempotencyKey !== undefined) {
    const keyed = deliveries.map((delivery) => ({
      ...delivery,
      id: receiptId(delivery.userId, idempotencyKey),
    }));
    const held = await notificationsModel.storedAmong(
      keyed.map(({ id }) => id),
    );
    return keyed.filter(({ id }) => !held.get(id)?.isIdempotent);
  }
  if (!dedupe) return deliveries;

  const guarded = deliveries.map((delivery) => ({
    delivery,
    ids: duplicateIds(delivery.userId, data, now),
  }));
  const held = await notificationsModel.storedAmong(
    guarded.flatMap(({ ids }) => [ids.current, ids.previous]),
  );
  const missing = guarded.flatMap(({ delivery, ids }) => {
    const previous = held.get(ids.previous);
    const isRepeat =
      held.has(ids.current) ||
      (previous && isWithinDuplicateWindow(previous.createdAt, now));
    return isRepeat ? [] : [{ ...delivery, duplicateId: ids.current }];
  });
  if (missing.length < guarded.length) {
    Logging.Debug(
      `[DMS] Notification "${data.title}" skipped for ${guarded.length - missing.length} recipients: the same one was sent less than ${DUPLICATE_WINDOW_MS / 1000}s ago`,
    );
  }
  return missing;
}

/**
 * Hands a stored notification to the registered e-mail channel when the
 * recipient has e-mail on for its subject. A channel that throws is logged
 * and the in-app delivery stands.
 */
async function deliverByEmail(
  userId: string,
  data: NotificationData,
  notification: UserNotification,
  preferences: () => Promise<Record<string, boolean>>,
): Promise<void> {
  const channel = emailChannelSlot.channel;
  const subject = subjectRegistry.get(
    `${data.subject.category.id}:${data.subject.id}`,
  );
  if (!channel || !subject || !isEmailOn(subject, await preferences())) {
    return;
  }
  try {
    await channel.deliver(userId, data, notification._id);
  } catch (error) {
    Logging.Error(
      `[DMS] Notification e-mail channel failed to deliver "${data.title}" to "${userId}"`,
      error,
    );
  }
}

/** Tells the user's open tabs nothing unread is left in the feed, `ids` having been read or deleted, with its counts after it. */
export async function publishAllNotificationsRead(
  userId: string,
  ids: string[],
  counts: UserNotificationCounts,
): Promise<void> {
  await publishNotificationEvent(userId, NOTIFICATION_ALL_READ_EVENT, {
    counts,
  });
  await publishToOtherHolders(userId, NOTIFICATION_READ_EVENT, ids);
}

export namespace internal {
  export const RegisterNotificationCategory = {
    register: (info: NotificationCategoryInfo) => {
      const existing = categoryRegistry.get(info.id);

      if (existing) {
        return;
      }

      categoryRegistry.set(info.id, info);
    },
    unregister: (info: NotificationCategoryInfo) => {
      if (
        interfaceInternal.categoryIdentity.isSame(
          categoryRegistry.get(info.id),
          info,
        )
      ) {
        categoryRegistry.delete(info.id);
      }
    },
  };

  export const RegisterNotificationEmailChannel = {
    register: (channel: NotificationEmailChannelInfo) => {
      emailChannelSlot.channel = channel;
    },
    unregister: (channel: NotificationEmailChannelInfo) => {
      if (
        interfaceInternal.emailChannelIdentity.isSame(
          emailChannelSlot.channel,
          channel,
        )
      ) {
        emailChannelSlot.channel = undefined;
      }
    },
  };

  export const RegisterNotificationSubject = {
    register: (info: NotificationSubjectInfo) => {
      if (!categoryRegistry.has(info.category.id)) {
        throw new Error(
          `Category "${info.category.id}" is not registered. Register the category before its subjects.`,
        );
      }

      const fullId = `${info.category.id}:${info.id}`;
      const existing = subjectRegistry.get(fullId);

      if (existing) {
        return;
      }

      subjectRegistry.set(fullId, info);
    },
    unregister: (info: NotificationSubjectInfo) => {
      const fullId = `${info.category.id}:${info.id}`;
      if (
        interfaceInternal.subjectIdentity.isSame(
          subjectRegistry.get(fullId),
          info,
        )
      ) {
        subjectRegistry.delete(fullId);
      }
    },
  };

  const readPreferences = sharedRead(async (userId) => {
    const stored = await GetModel(
      UserNotificationPreferencesModel,
    ).getOrCreatePreferences(userId);
    return stored.preferences ?? {};
  });

  /** A user's stored preferences, read once per delivery and only when needed. */
  function preferencesReader(
    userId: string,
  ): () => Promise<Record<string, boolean>> {
    let read: Promise<Record<string, boolean>> | undefined;
    return () => {
      read ??= readPreferences(userId);
      return read;
    };
  }

  /**
   * The preferences of a page of users, read together and only when needed. A
   * user without stored ones has every default, which an empty map reads as.
   */
  function pagePreferences(
    userIds: string[],
  ): (userId: string) => Promise<Record<string, boolean>> {
    let page: Promise<Map<string, Record<string, boolean>>> | undefined;
    return async (userId) => {
      page ??= GetModel(UserNotificationPreferencesModel).storedByUserIds(
        userIds,
      );
      return (await page).get(userId) ?? {};
    };
  }

  async function canSendNotification(
    data: NotificationData,
    preferences: () => Promise<Record<string, boolean>>,
  ): Promise<boolean> {
    const preferenceKey = `${data.subject.category.id}:${data.subject.id}`;
    const subject = subjectRegistry.get(preferenceKey);
    if (!subject) return false;
    if (isSubjectLocked(subject)) return true;
    return (await preferences())[preferenceKey] ?? true;
  }

  export async function SendToUser(
    userId: string,
    data: NotificationData,
    groupId?: string,
    idempotencyKey?: string,
    delivery: DeliveryOptions = {},
  ): Promise<void> {
    if (!isDeliverable(data, `"${userId}"`)) return;

    const preferences = preferencesReader(userId);
    if (!(await canSendNotification(data, preferences))) return;

    const created = await store(userId, data, {
      groupId,
      idempotencyKey,
      dedupe: delivery.dedupe !== false,
    });

    if (created) await announce(created, data, preferences);
  }

  /** Tells the recipient's open tabs, then the e-mail channel, of a stored notification. */
  async function announce(
    notification: UserNotification,
    data: NotificationData,
    preferences: () => Promise<Record<string, boolean>>,
  ): Promise<void> {
    const { userId } = notification;
    await publishNotificationEvent(userId, NOTIFICATION_NEW_EVENT, {
      notification,
    });
    await deliverByEmail(userId, data, notification, preferences);
  }

  export async function SendToUsers(
    userIds: string[],
    data: NotificationData,
    readScope: ReadScope = "individual",
    idempotencyKey?: string,
    delivery: DeliveryOptions = {},
  ): Promise<void> {
    if (!isDeliverable(data, `list of ${userIds.length}`)) return;
    const groupId = buildGroupId(readScope, idempotencyKey);
    await sendToUsersWithGroupId(userIds, data, {
      groupId,
      idempotencyKey,
      dedupe: delivery.dedupe !== false,
    });
  }

  async function sendToUsersWithGroupId(
    userIds: string[],
    data: NotificationData,
    options: StoreOptions,
  ): Promise<void> {
    const uniqueUserIds = [...new Set(userIds)];
    for (
      let start = 0;
      start < uniqueUserIds.length;
      start += NOTIFICATION_RECIPIENT_PAGE_SIZE
    ) {
      await sendToPage(
        uniqueUserIds.slice(start, start + NOTIFICATION_RECIPIENT_PAGE_SIZE),
        data,
        options,
      );
    }
  }

  /**
   * Stores a page of recipients in one write. When the database refuses one of
   * its rows, the recipients left without theirs are sent to one at a time. A
   * page stored past the end of its duplicate window is sent again in the next.
   */
  async function sendToPage(
    userIds: string[],
    data: NotificationData,
    options: StoreOptions,
  ): Promise<void> {
    const preferences = pagePreferences(userIds);
    const wanted = await Promise.all(
      userIds.map((userId) =>
        canSendNotification(data, () => preferences(userId)),
      ),
    );
    const now = new Date();
    const deliveries = await missingDeliveries(
      userIds.filter((_, index) => wanted[index]),
      data,
      options,
      now,
    );
    const notificationsModel = GetModel(UserNotificationsModel);
    const stored = await notificationsModel.createMany(deliveries);
    const isGuarded = options.dedupe && options.idempotencyKey === undefined;
    if (isGuarded && stored.length > 0 && isStoredPastWindow(now, new Date())) {
      await notificationsModel.table
        .getAll(stored.map(({ _id }) => _id))
        .delete()
        .run();
      return sendToPage(userIds, data, options);
    }
    await runInBatches(stored, NOTIFICATION_SEND_BATCH_SIZE, (notification) =>
      announce(notification, data, () => preferences(notification.userId)),
    );

    if (stored.length === deliveries.length) return;
    const reached = new Set(stored.map(({ userId }) => userId));
    await runInBatches(
      deliveries.filter(({ userId }) => !reached.has(userId)),
      NOTIFICATION_SEND_BATCH_SIZE,
      ({ userId }) =>
        SendToUser(userId, data, options.groupId, options.idempotencyKey, {
          dedupe: options.dedupe,
        }),
    );
  }

  export async function SendToRoles(
    roleIds: string[],
    data: NotificationData,
    options: RoleSendOptions = {},
  ): Promise<void> {
    if (roleIds.length === 0 || !isDeliverable(data, "roles")) {
      return;
    }

    const userIds = await userIdsHoldingAnyRole(
      GetModel(TenantMemberModel, options.tenantId ?? CROSS_INSTANCE),
      roleIds,
    );

    if (userIds.length === 0) {
      return;
    }

    await SendToUsers(
      userIds,
      data,
      options.readScope,
      options.idempotencyKey,
      { dedupe: options.dedupe },
    );
  }

  export async function SendToAll(
    data: NotificationData,
    readScope: ReadScope = "individual",
    idempotencyKey?: string,
    delivery: DeliveryOptions = {},
  ): Promise<void> {
    if (!isDeliverable(data, "everyone")) return;
    const userModel = GetModel(UserModel);
    const groupId = buildGroupId(readScope, idempotencyKey);
    let lastId = "";
    while (true) {
      const users = await userModel.table
        .filter((user) => user.key("_id").gt(lastId))
        .orderBy("_id")
        .slice(0, NOTIFICATION_RECIPIENT_PAGE_SIZE)
        .pluck("_id")
        .run();
      await sendToUsersWithGroupId(
        users.map((user) => user._id),
        data,
        { groupId, idempotencyKey, dedupe: delivery.dedupe !== false },
      );
      const last = users.at(-1);
      if (!last || users.length < NOTIFICATION_RECIPIENT_PAGE_SIZE) break;
      lastId = last._id;
    }
  }
}
