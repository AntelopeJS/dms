const USER_NOTIFICATION_TOPIC_PREFIX = "notifications:user:";
const MENU_TOPIC_PREFIX = "menu:tenant:";
const MEMBER_MENU_TOPIC_PREFIX = "menu:member:";
const SIGN_IN_TOPIC_PREFIX = "sign-ins:user:";

export const MENU_CHANGED_EVENT_TYPE = "menu-changed";

/** Every session of one tenant, for menu invalidations scoped to it. */
export function buildMenuTopic(tenantId: string): string {
  return `${MENU_TOPIC_PREFIX}${tenantId}`;
}

/**
 * The sessions of one user in one tenant, for a change of what that member
 * may open (their roles, their ownership, a role they hold): only their menus
 * reload, not the whole workspace's.
 */
export function buildMemberMenuTopic(tenantId: string, userId: string): string {
  return `${MEMBER_MENU_TOPIC_PREFIX}${tenantId}:${userId}`;
}

/**
 * Every connected session, for a menu invalidation that names no tenant. Its
 * name sits outside the per-tenant prefix, so no tenant id can collide with it.
 */
export const MENU_BROADCAST_TOPIC = "menu:all";

export function buildUserNotificationTopic(userId: string): string {
  return `${USER_NOTIFICATION_TOPIC_PREFIX}${userId}`;
}

/** Where every instance hears that sign-in sessions of the user ended. */
export function buildSignInTopic(userId: string): string {
  return `${SIGN_IN_TOPIC_PREFIX}${userId}`;
}

const pageTopics = new Map<string, Set<string>>();

export function registerPageTopic(pageId: string, topic: string): void {
  let topics = pageTopics.get(pageId);
  if (!topics) {
    topics = new Set();
    pageTopics.set(pageId, topics);
  }
  topics.add(topic);
}

export function unregisterPageTopic(pageId: string, topic: string): void {
  const topics = pageTopics.get(pageId);
  if (!topics) return;
  topics.delete(topic);
  if (topics.size === 0) pageTopics.delete(pageId);
}

export function clearPageTopics(pageId: string): void {
  pageTopics.delete(pageId);
}

export function getPageTopics(pageId: string): ReadonlySet<string> {
  return pageTopics.get(pageId) ?? new Set();
}
