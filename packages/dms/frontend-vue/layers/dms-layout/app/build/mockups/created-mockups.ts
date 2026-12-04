import type {
  FeedPayload,
  FollowedFeed,
  RealtimeFeed,
} from "#dms-core/app/entries/utils/realtimeFeeds";
import { isString } from "#dms-core/app/utils/type-check";

/**
 * The route that sends the mockups that get created on a feed of the tab's
 * realtime session, under the backend's base URL.
 */
export const CREATED_FEED_ENDPOINT = "/api/mockup/events/created/feed";

/** The event that feed sends for each mockup whose spec did not exist before. */
export const CREATED_EVENT = "created";

const TRAILING_SLASHES = /\/+$/;

/** A mockup that was created: its folder name, and its title when its spec has one. */
export interface CreatedMockup {
  name: string;
  title?: string;
}

/** What the dashboard does about a created mockup. */
export type CreatedReaction =
  | { kind: "none" }
  | { kind: "navigate"; path: string }
  | { kind: "toast"; title: string; path: string };

/** The path of the mockup viewer, which `?name=<mockup>` points at one mockup. */
export const VIEWER_PATH = "/mockup";

/** The viewer of the mockup called `name`. */
export function viewerPath(name: string): string {
  return `${VIEWER_PATH}?name=${encodeURIComponent(name)}`;
}

/** The payload of a `created` event as a {@link CreatedMockup}; undefined when it is not one. */
export function parseCreated(payload: FeedPayload): CreatedMockup | undefined {
  const { name, title } = payload;
  if (!isString(name) || name === "") return undefined;
  return isString(title) && title !== "" ? { name, title } : { name };
}

/**
 * Whether `path` is the Mockups list page: the one place a created mockup
 * opens by itself. A trailing slash and the query do not matter.
 */
export function isOnList(path: string, listPath: string): boolean {
  return path.replace(TRAILING_SLASHES, "") === listPath;
}

/**
 * What to do about `created` while the dashboard shows `currentPath`: open
 * its viewer from the Mockups list page, where the user asked for it, and
 * anywhere else leave the user where they are and offer it. Nothing, when
 * the user already views it (`viewing` is the name the viewer shows, if
 * `currentPath` is the viewer): the "New mockup" form opened it.
 */
export function reactionTo(
  created: CreatedMockup,
  currentPath: string,
  listPath: string,
  viewing?: string,
): CreatedReaction {
  if (currentPath === VIEWER_PATH && viewing === created.name) {
    return { kind: "none" };
  }
  const path = viewerPath(created.name);
  return isOnList(currentPath, listPath)
    ? { kind: "navigate", path }
    : { kind: "toast", title: created.title ?? created.name, path };
}

export interface CreatedStream {
  close: () => void;
}

/** What a created-mockups stream follows its feed with: the tab's realtime engine. */
export interface FeedFollower {
  follow: (feed: RealtimeFeed) => FollowedFeed;
}

/**
 * Follows the created mockups on a feed of the tab's realtime session for as
 * long as it is not closed, and calls `onCreated` for each valid `created`
 * event. The realtime engine attaches the feed again to each session the tab
 * opens, and asks again after a refusal.
 */
export function openCreatedStream(
  realtime: FeedFollower,
  endpoint: string,
  onCreated: (created: CreatedMockup) => void,
): CreatedStream {
  const followed = realtime.follow({
    url: endpoint,
    onEvent: (type, payload) => {
      if (type !== CREATED_EVENT) return;
      const created = parseCreated(payload);
      if (created) onCreated(created);
    },
  });
  return { close: followed.stop };
}
