import { assert } from "@antelopejs/interface-api-util";
import {
  type NotificationFeedFilter,
  type NotificationReadState,
  parseNotificationFeedQuery,
  type UserNotificationsModel,
} from "../../../db/models";
import { ownValue } from "../../../utils";

const HTTP_BAD_REQUEST = 400;
const READ_FILTER_KEY = "filter_isRead";
const SEARCH_KEY = "search";
const READ_STATES = {
  "is:false": "unread",
  "is:true": "read",
} satisfies Record<string, NotificationReadState>;

/** How many rows a read state lists in a user's whole feed. */
const TOTALS: Record<
  NotificationReadState | "all",
  (model: UserNotificationsModel, userId: string) => Promise<number>
> = {
  all: (model, userId) => model.countVisible(userId),
  unread: (model, userId) => model.countUnread(userId),
  read: async (model, userId) => {
    const { all, unread } = await model.countFeed(userId);
    return Math.max(all - unread, 0);
  },
};

/** What a request for the inbox table narrows the feed to. */
type InboxFilter = Pick<NotificationFeedFilter, "readState" | "search">;

/**
 * The read-state tab and the `search` of an inbox table request. The table
 * serves titles and descriptions as stored, so a message key matches by its
 * own text. An over-long search is refused.
 */
export async function readInboxFilter(
  query: URLSearchParams,
  model: UserNotificationsModel,
  userId: string,
): Promise<InboxFilter> {
  const readState = ownValue(READ_STATES, query.get(READ_FILTER_KEY) ?? "");
  const searched = parseNotificationFeedQuery({
    q: query.get(SEARCH_KEY) ?? undefined,
  });
  assert(searched, HTTP_BAD_REQUEST, "error.request_refused");
  if (!searched.search) return { readState };
  const { messageKeys } = await model.getFeedFacets(userId);
  const text = searched.search.text.toLowerCase();
  const keys = messageKeys.filter((key) =>
    `$${key}`.toLowerCase().includes(text),
  );
  return { readState, search: { ...searched.search, keys } };
}

/** How many rows `filter` keeps in a user's feed. */
export async function countInbox(
  model: UserNotificationsModel,
  userId: string,
  filter: InboxFilter,
): Promise<number> {
  const readState = filter.readState ?? "all";
  if (!filter.search) return TOTALS[readState](model, userId);
  const { all, unread } = await model.countFilteredFeed(userId, filter);
  return { all, unread, read: Math.max(all - unread, 0) }[readState];
}
