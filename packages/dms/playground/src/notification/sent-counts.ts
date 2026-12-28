const sentCounts = new Map<string, number>();

/** How many notifications a user sent from the demo since the server started. */
export function sentNotificationCount(userId: string): number {
  return sentCounts.get(userId) ?? 0;
}

export function countSentNotification(userId: string): void {
  sentCounts.set(userId, sentNotificationCount(userId) + 1);
}
