import { createHash } from "node:crypto";
import type { NotificationData } from "@antelopejs/interface-dms/notifications/types";

/** Identical notifications sent to one person this close together are one. */
export const DUPLICATE_WINDOW_MS = 10 * 1000;

const DUPLICATE_ID_PREFIX = "notification-recent:";

/**
 * What makes two deliveries the same notification: what it says, where it
 * leads, what it is filed under and how it looks. Two notices worded alike
 * but about different subjects are two notices.
 */
export type DuplicateIdentity = Pick<
  NotificationData,
  "title" | "description" | "params" | "linkTo" | "subject" | "tone" | "icon"
>;

/** The row ids a delivery is stored under, now and in the window before. */
export interface DuplicateIds {
  /** The id this delivery takes, unless another copy holds it already. */
  current: string;
  /**
   * The id a copy sent in the previous window took: a copy sent just before
   * the window turned is still a duplicate.
   */
  previous: string;
}

/** Params in key order, so two senders building them differently still match. */
function sortedParams(
  params: DuplicateIdentity["params"],
): [string, string | number][] {
  return Object.entries(params ?? {}).sort(([left], [right]) =>
    left < right ? -1 : Number(left > right),
  );
}

function duplicateId(
  userId: string,
  data: DuplicateIdentity,
  window: number,
): string {
  const identity = JSON.stringify([
    userId,
    data.title,
    data.description,
    sortedParams(data.params),
    data.linkTo || null,
    data.subject.category.id,
    data.subject.id,
    data.tone ?? null,
    data.icon,
    window,
  ]);
  return `${DUPLICATE_ID_PREFIX}${createHash("sha256").update(identity).digest("hex")}`;
}

function windowOf(instant: Date): number {
  return Math.floor(instant.getTime() / DUPLICATE_WINDOW_MS);
}

/**
 * Deterministic ids for a delivery: the same recipient and content in the
 * same 10-second window give the same id, on every instance, so the database
 * refuses the second insert.
 */
export function duplicateIds(
  userId: string,
  data: DuplicateIdentity,
  now: Date,
): DuplicateIds {
  const window = windowOf(now);
  return {
    current: duplicateId(userId, data, window),
    previous: duplicateId(userId, data, window - 1),
  };
}

/**
 * Whether a copy stored at `createdAt` still makes a delivery at `now` a
 * duplicate. Either way round: another instance's clock may run ahead.
 */
export function isWithinDuplicateWindow(createdAt: Date, now: Date): boolean {
  const elapsed = now.getTime() - new Date(createdAt).getTime();
  return Math.abs(elapsed) < DUPLICATE_WINDOW_MS;
}

/**
 * Whether a copy sent at `sentAt` and stored by `storedAt` was stored past the
 * end of its window, where a copy sent in the next one may have missed it. A
 * write longer than a window counts as in time, so a slow database ends the send.
 */
export function isStoredPastWindow(sentAt: Date, storedAt: Date): boolean {
  return (
    windowOf(sentAt) !== windowOf(storedAt) &&
    isWithinDuplicateWindow(sentAt, storedAt)
  );
}
