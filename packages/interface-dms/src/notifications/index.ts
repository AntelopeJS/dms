import { NotificationBuilder } from "./builder";
import { internal } from "./internal";

export { internal };
export * from "./types";
import type {
  NotificationCategoryInfo,
  NotificationEmailChannelInfo,
  NotificationSubjectInfo,
} from "./types";

/**
 * Starts a notification.
 *
 * @example
 * ```ts
 * await Notification()
 *   .icon("i-ph-truck")
 *   .title("Order shipped")
 *   .description("Your order left the warehouse.")
 *   .subject(orderSubject)
 *   .linkTo("/shop/orders")
 *   .build()
 *   .toUser(userId);
 * ```
 */
export function Notification(): NotificationBuilder {
  return new NotificationBuilder();
}

/**
 * Registers a category and returns it, to declare its subjects with. Call it at
 * the top level of a file loaded at startup, before its subjects.
 *
 * The first category registered under an id wins, and a later one is ignored.
 * The registration goes away with the module that made it.
 */
export function NotificationCategory(
  id: string,
  category: Omit<NotificationCategoryInfo, "id">,
) {
  const notificationCategory: NotificationCategoryInfo = {
    id,
    ...category,
  };
  internal.categoryIdentity.stamp(notificationCategory);
  internal.RegisterNotificationCategory.register(notificationCategory);
  return notificationCategory;
}

/**
 * Registers a subject under a category and returns it, to send notifications
 * under. Call it at the top level of a file loaded at startup.
 *
 * The DMS refuses a subject whose category is not registered yet, with an
 * error, and then delivers nothing sent under it. The first subject registered
 * under an id wins within its category, and a later one is ignored. The
 * registration goes away with the module that made it.
 */
export function NotificationSubject(
  id: string,
  subject: Omit<NotificationSubjectInfo, "id">,
) {
  const notificationSubject: NotificationSubjectInfo = {
    id,
    ...subject,
  };
  internal.subjectIdentity.stamp(notificationSubject);
  internal.RegisterNotificationSubject.register(notificationSubject);
  return notificationSubject;
}

/**
 * Registers the e-mail channel: every notification stored in a user's feed is
 * also handed to `deliver` when its subject offers e-mail and the user has it
 * on. One module registers it; a later registration replaces the earlier one.
 * The registration goes away with the module that made it.
 */
export function NotificationEmailChannel(
  channel: NotificationEmailChannelInfo,
): NotificationEmailChannelInfo {
  internal.emailChannelIdentity.stamp(channel);
  internal.RegisterNotificationEmailChannel.register(channel);
  return channel;
}

/** Category of the five built-in subjects. A module can add its own to it. */
export const SystemCategory = NotificationCategory("system", {
  labelKey: "dms.notifications.categories.system",
  descriptionKey: "dms.notifications.categories.system_desc",
  icon: "i-ph-gear",
  togglePermission: "default",
});

/**
 * For a message no other subject fits. Users cannot turn it off. The DMS sends
 * nothing under it.
 */
export const GeneralSubject = NotificationSubject("general", {
  category: SystemCategory,
  labelKey: "dms.notifications.subjects.general",
  descriptionKey: "dms.notifications.subjects.general_desc",
  togglePermission: "forbidden",
});

/**
 * Sign-ins, and changes of the password, the email, the two-factor methods and
 * the backup codes of the user.
 */
export const SecuritySubject = NotificationSubject("security", {
  category: SystemCategory,
  labelKey: "dms.notifications.subjects.security",
  descriptionKey: "dms.notifications.subjects.security_desc",
  togglePermission: "default",
});

/** The welcome message, and changes of the user's own roles and ownership. */
export const AccountSubject = NotificationSubject("account", {
  category: SystemCategory,
  labelKey: "dms.notifications.subjects.account",
  descriptionKey: "dms.notifications.subjects.account_desc",
  togglePermission: "default",
});

/**
 * What other people do in the workspace: a member who joins or is removed, the
 * outcome of an invitation, a change of a role's permissions.
 */
export const CollaborationSubject = NotificationSubject("collaboration", {
  category: SystemCategory,
  labelKey: "dms.notifications.subjects.collaboration",
  descriptionKey: "dms.notifications.subjects.collaboration_desc",
  togglePermission: "default",
});

/** What an automation sends with its action that sends a notification. */
export const AutomationSubject = NotificationSubject("automation", {
  category: SystemCategory,
  labelKey: "dms.notifications.subjects.automation",
  descriptionKey: "dms.notifications.subjects.automation_desc",
  togglePermission: "default",
});
