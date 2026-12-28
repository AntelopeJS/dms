import { createHash } from "node:crypto";
import type {
  NotificationData,
  NotificationTone,
} from "@antelopejs/interface-dms/notifications/types";
import type { UserNotification } from "../tables";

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

/** The row id a recipient's delivery takes under an idempotency key. */
export function receiptId(userId: string, key: string): string {
  return `notification:${createHash("sha256")
    .update(JSON.stringify([key, userId]))
    .digest("hex")}`;
}

/** The row that stores a delivery, without an id when nothing fixes it. */
export function buildNotificationRow({
  id,
  duplicateId,
  ...delivery
}: NewUserNotification): Partial<UserNotification> {
  const row: Partial<UserNotification> = {
    ...delivery,
    linkTo: delivery.linkTo || null,
    params: delivery.params || null,
    isRead: false,
    groupId: delivery.groupId || null,
    tone: delivery.tone ?? null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  if (id !== undefined) {
    row._id = id;
    row.isIdempotent = true;
  } else if (duplicateId !== undefined) {
    row._id = duplicateId;
  }
  return row;
}
