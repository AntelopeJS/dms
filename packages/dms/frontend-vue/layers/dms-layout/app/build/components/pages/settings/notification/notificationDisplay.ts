import { formatDate } from "#dms-core/app/utils/formatter";
import {
  formatShortDate,
  type RelativeDayBucket,
  relativeDayBucket,
} from "#dms-ui/app/entries/components/activity-feed/activityFeedDays";
import type {
  NotificationTone,
  UserNotification,
} from "../../../../../composables/notification/useNotifications";
import { isString } from "#dms-core/app/utils/type-check";

/** The country a sign-in came from, as an ISO 3166-1 alpha-2 code. */
const COUNTRY_CODE_PARAM = "countryCode";
/** The country's name, as the texts interpolate it. */
const COUNTRY_PARAM = "country";
const COUNTRY_NAME_KEY_PREFIX = "country.";

/** What the server stores in place of the name or email of a deleted member. */
const DELETED_MEMBER_PARAM = "$dms.notifications.deleted_member";

const nameDeletedMembers = (
  params: UserNotification["params"],
  t: (key: string) => string,
): UserNotification["params"] => {
  const entries = Object.entries(params ?? {});
  if (!entries.some(([, value]) => value === DELETED_MEMBER_PARAM))
    return params;
  const name = t(DELETED_MEMBER_PARAM.slice(1));
  return Object.fromEntries(
    entries.map(([key, value]) => [
      key,
      value === DELETED_MEMBER_PARAM ? name : value,
    ]),
  );
};

/**
 * A notification's parameters as its texts interpolate them: a deleted member
 * and the country, named in the reader's language. The country is named from
 * its code, where the server wrote the name in the language the account read
 * at the time. A code the locale does not name keeps the server's name.
 */
export const localizeNotificationParams = (
  stored: UserNotification["params"],
  t: (key: string) => string,
): UserNotification["params"] => {
  const params = nameDeletedMembers(stored, t);
  const code = params?.[COUNTRY_CODE_PARAM];
  if (!isString(code)) return params;
  const key = `${COUNTRY_NAME_KEY_PREFIX}${code}`;
  const name = t(key);
  return name === key ? params : { ...params, [COUNTRY_PARAM]: name };
};

/**
 * Notifications without a tone stand out in `primary` until read. Mirrors
 * the server's `resolveNotificationTone` (`src/utils/notification-tones.ts`),
 * which weighs the unread badge of the bell and the navigation with it; a
 * repository check holds the two together.
 */
export const resolveNotificationTone = (
  notification: UserNotification,
): NotificationTone =>
  notification.tone ?? (notification.isRead ? "neutral" : "primary");

/** Strongest first, as the server ranks the tones of the unread badge. */
const UNREAD_TONE_ORDER: NotificationTone[] = [
  "error",
  "warning",
  "primary",
  "success",
  "neutral",
];

/**
 * The unread badge's tone once `incoming` arrives: an unread notification can
 * only strengthen it, so the stronger of the current tone and its own, as
 * the server would weigh the whole feed.
 */
export const unreadToneWith = (
  current: NotificationTone | undefined,
  incoming: UserNotification,
): NotificationTone | undefined => {
  if (incoming.isRead) return current;
  const tones = new Set([current, resolveNotificationTone(incoming)]);
  return UNREAD_TONE_ORDER.find((tone) => tones.has(tone));
};

/** Inbox sections, newest first. */
export type NotificationDayGroupKey = RelativeDayBucket;

export interface NotificationDayGroup {
  key: NotificationDayGroupKey;
  items: UserNotification[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_GROUP_ORDER: NotificationDayGroupKey[] = ["today", "week", "older"];

/** Splits a newest-first feed into Today, Earlier this week and Older. */
export const groupNotificationsByDay = (
  items: UserNotification[],
  now = new Date(),
): NotificationDayGroup[] => {
  const buckets = new Map<NotificationDayGroupKey, UserNotification[]>();
  for (const item of items) {
    const key = relativeDayBucket(new Date(item.createdAt), now);
    buckets.set(key, [...(buckets.get(key) ?? []), item]);
  }
  return DAY_GROUP_ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    items: buckets.get(key) ?? [],
  }));
};

/** Mono time stamp: relative within a day, then a short date. */
export const formatNotificationTime = (
  createdAt: string,
  locale: string,
  formatRecent: (date: string) => string,
  now = new Date(),
): string => {
  const date = new Date(createdAt);
  if (now.getTime() - date.getTime() < DAY_MS) return formatRecent(createdAt);
  return formatShortDate(date, now, locale);
};

const FULL_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};

/** The exact date and time, in the user's language, for a time's hover title. */
export const formatNotificationFullTime = (
  createdAt: string,
  locale: string,
): string | undefined =>
  formatDate(createdAt, locale, FULL_TIME_FORMAT) ?? undefined;

/**
 * The matrix lays out from its own width (`@container/matrix` on the table),
 * not the viewport's: the settings column at 1024px is narrower than a phone
 * in landscape, and four fixed columns left the subject about 50px there.
 */
export const MATRIX_CONTAINER_CLASS = "@container/matrix";

/**
 * v2 .cs-matrix grid: subject, in-app, email, state. Under 672px of matrix
 * the state column goes; under 448px (phones) only the subject and in-app
 * columns remain. The email column fits its header on one line, in French
 * too.
 */
const MATRIX_GRID_CLASS =
  "grid grid-cols-[minmax(0,1fr)_80px_120px_168px] items-center gap-x-3 px-4.5 @max-2xl/matrix:grid-cols-[minmax(0,1fr)_80px_120px] @max-2xl/matrix:[&>:nth-child(4)]:hidden @max-md/matrix:grid-cols-[minmax(0,1fr)_60px] @max-md/matrix:[&>:nth-child(n+3)]:hidden";

/**
 * The grid without the email column, while no mail channel is registered:
 * subject, in-app, state. A column of dashes under a "Soon" badge said
 * nothing a row could act on; the footer note says it once.
 */
const MATRIX_GRID_IN_APP_ONLY_CLASS =
  "grid grid-cols-[minmax(0,1fr)_80px_168px] items-center gap-x-3 px-4.5 @max-2xl/matrix:grid-cols-[minmax(0,1fr)_80px] @max-2xl/matrix:[&>:nth-child(3)]:hidden @max-md/matrix:grid-cols-[minmax(0,1fr)_60px]";

/** The row grid of the matrix, with the email column while mail is delivered. */
export const matrixGridClass = (emailChannel: boolean): string =>
  emailChannel ? MATRIX_GRID_CLASS : MATRIX_GRID_IN_APP_ONLY_CLASS;

/**
 * The subject's indent under its category: past the caret and the icon
 * well, under the category's title. Dropped where only two columns remain.
 */
export const MATRIX_SUBJECT_INDENT_CLASS = "pl-16.5 @max-md/matrix:pl-0";

/** Id of the element holding a category's subjects, for `aria-controls`. */
export const categorySubjectsElementId = (categoryId: string) =>
  `notification-category-subjects-${categoryId}`;

/** The frame of a notification's source tag, a mono `tag` badge. */
export const SOURCE_TAG_CLASS =
  "inline-flex h-4.5 items-center border-thin border-accented whitespace-nowrap text-muted";

export const MODULE_TAG_CLASS =
  "border-(--dms-accent-line) bg-(--dms-accent-tint) text-primary";

/** Where a notification comes from, shown as a mono tag. */
export interface NotificationSourceTag {
  label: string;
  /** A module's own tag (`SaaS`), drawn in the accent. */
  isModule: boolean;
}
