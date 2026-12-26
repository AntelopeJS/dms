import type { Tone } from "../base/types/tone";

/**
 * Whether users may turn a subject off. A subject is locked when it declares
 * `forbidden` and its category declares `default` or `forbidden`. In every
 * other case, users may turn it off.
 *
 * The DMS delivers a locked subject whatever the user's preference says, by
 * e-mail too when the subject offers it, and answers 403 to a change that turns
 * it off.
 */
export type TogglePermission = "allowed" | "forbidden" | "default";

/**
 * How the copies of one send to several recipients are marked as read.
 * `individual`: each recipient has their own read state. `shared`: once one
 * recipient reads the notification, it is read for all of them.
 */
export type ReadScope = "individual" | "shared";

/** Colour of the icon well a notification is listed with. */
export type NotificationTone = Extract<
  Tone,
  "neutral" | "primary" | "success" | "warning" | "error"
>;

/** A group of subjects in the notification settings. */
export interface NotificationCategoryInfo {
  /** Unique across the modules. It starts the preference key of its subjects. */
  id: string;
  /** Translation key of the name shown in the settings. */
  labelKey: string;
  /** Translation key of the text shown with the name. */
  descriptionKey?: string;
  /** Icon name, such as `i-ph-shopping-cart`. */
  icon: string;
  /**
   * With `default` or `forbidden`, a subject of the category that declares
   * `forbidden` is locked. With `allowed` or without it, users may turn every
   * subject of the category off.
   */
  togglePermission?: TogglePermission;
  /**
   * Translation key of a short module tag (`SaaS`) shown next to the category
   * and on its notifications. Without it, the inbox tags a notification with
   * the label of its subject.
   */
  tagKey?: string;
}

/** One kind of notification, which a user turns on or off in the settings. */
export interface NotificationSubjectInfo {
  /**
   * Unique within the category. The DMS stores a user's preference under
   * `<category id>:<subject id>`.
   */
  id: string;
  /** The category as `NotificationCategory` returned it. */
  category: NotificationCategoryInfo;
  /** Translation key of the name shown in the settings. */
  labelKey: string;
  /** Translation key of the text shown with the name. */
  descriptionKey?: string;
  /**
   * `forbidden` keeps users from turning the subject off, when the category
   * declares `default` or `forbidden`. Users may turn it off otherwise.
   */
  togglePermission?: TogglePermission;
  /** Translation key of a badge shown next to the subject label (`Developer mode`). */
  badgeKey?: string;
  /**
   * Whether the subject also reaches its recipients by e-mail, next to the
   * in-app feed. `true` offers it off until the user turns it on;
   * `{ defaultOn: true }` offers it on until the user turns it off. Unset or
   * `false`: in-app only. E-mail is delivered only once a module registers
   * the e-mail channel (`NotificationEmailChannel`). A user who turns the
   * subject off in the app gets no e-mail for it either.
   */
  email?: boolean | { defaultOn?: boolean };
}

/**
 * The e-mail channel a mail module registers. The DMS calls `deliver` once
 * per stored in-app notification whose recipient has e-mail on for its
 * subject.
 */
export interface NotificationEmailChannelInfo {
  /**
   * Hands one notification to the channel, with the id of the in-app
   * notification it follows. A rejection is logged and never fails the
   * in-app delivery. Sends wait for it, so queue slow work.
   */
  deliver(
    userId: string,
    data: NotificationData,
    notificationId: string,
  ): Promise<void> | void;
}

/** How a delivery is stored, whoever receives it. */
export interface DeliveryOptions {
  /**
   * By default, a notification identical to one the same recipient received
   * less than 10 seconds before is not stored again: a form submitted twice,
   * a hook firing on every instance, a retried request. Identical means the
   * same title, description, params, link, category, subject, tone and icon.
   * `false` stores every send. A keyed send (`idempotencyKey`) is stored once
   * per key either way.
   */
  dedupe?: boolean;
}

/** Options every method of `SendableNotification` takes. */
export interface SendOptions extends DeliveryOptions {
  /** `individual` by default. `toUser` ignores it. */
  readScope?: ReadScope;
  /**
   * The workspace the notification is about. The e-mail channel receives it
   * in `NotificationData.tenantId`. `toRoles` also limits its recipients to
   * this tenant's members holding the roles; without it, the holders are
   * looked up in every tenant.
   */
  tenantId?: string;
  /**
   * Stable event key, unique across notification producers. Retries preserve
   * delivery and dismissal state. The first send under a key wins: a later one
   * to the same user stores nothing, even with another content. Every module
   * shares the keys, so start yours with your module's id.
   */
  idempotencyKey?: string;
}

/** Options of `toRoles`: a send to the holders of roles. */
export interface RoleSendOptions extends SendOptions {}

/** The content of a notification, as the builder assembles it. */
export interface NotificationData {
  /** Icon name, such as `i-ph-truck`. */
  icon: string;
  /**
   * A text, or a translation key that starts with `$` and takes the values of
   * `params`. The DMS delivers no notification with a blank title, and logs an
   * error.
   */
  title: string;
  /**
   * A text, or a translation key that starts with `$` and takes the values of
   * `params`.
   */
  description: string;
  /**
   * Decides the preference a user turns the notification off with. The DMS
   * delivers nothing under a subject that is not registered, and logs nothing.
   */
  subject: NotificationSubjectInfo;
  /** Dashboard path a click opens, such as `/settings/user/profile`. */
  linkTo?: string;
  /**
   * Interpolation values. Next to a user's name, give their id under the same
   * key followed by `Id` (`buyer` and `buyerId`): the DMS replaces both when
   * the account is deleted.
   */
  params?: Record<string, string | number>;
  /** Icon well colour; unset notifications use `primary` while unread, neutral once read. */
  tone?: NotificationTone;
  /** The workspace the notification is about, from `SendOptions.tenantId`. */
  tenantId?: string;
}

/** The fields `NotificationBuilder.build` needs. */
export type RequiredFields = "icon" | "title" | "description" | "subject";
