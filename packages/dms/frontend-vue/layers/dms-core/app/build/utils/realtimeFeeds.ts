import { isJsonObject, type JsonObject } from "./json";
import { isRecord } from "./record";
import { isString } from "../../utils/type-check";

const FEED_CLOSE_PATH = "/api/realtime/feed/close";
const SESSION_HEADER = "x-realtime-session";
/** How long a feed waits before it asks its route again after a refusal. */
const FEED_RETRY_MS = 2000;

/** What a feed's event carries. */
export type FeedPayload = JsonObject;

/**
 * A stream of events a backend route attaches to the tab's realtime session,
 * so they ride the connection the browser's tabs share instead of a stream of
 * their own: each long-lived stream takes one of the six HTTP/1.1
 * connections a browser opens per host.
 */
export interface RealtimeFeed {
  /** The route that attaches the feed: POSTed `{ ...body, feed }`, with the session in `x-realtime-session`, each time a session opens. */
  url: string;
  body?: JsonObject;
  onEvent: (type: string, payload: FeedPayload) => void;
  /** true once the route attached the feed to the open session, false when that session goes. */
  onConnection?: (isConnected: boolean) => void;
}

export interface FollowedFeed {
  /** Asks the route again on the open session: it sends what it sends on attach, a state whole, again. */
  reattach: () => void;
  stop: () => void;
}

/** What follows a feed: the tab's realtime engine. */
export interface FeedFollower {
  /** Follows `feed` on every session the tab opens, until stopped: its events ride the connection the browser's tabs share. */
  follow: (feed: RealtimeFeed) => FollowedFeed;
}

/** A feed's frame, as the topic handlers of the realtime engine receive it. */
interface FeedFrame {
  topic: string;
  type?: unknown;
  payload?: unknown;
}

export interface RealtimeFeedsOptions {
  baseUrl: string;
  /** Hands the frames of `topic`, the feed's id, to `handler` until the returned function is called. */
  subscribe: (topic: string, handler: (frame: FeedFrame) => void) => () => void;
}

export interface RealtimeFeeds extends FeedFollower {
  /** Attaches every followed feed to `sessionId`, the tab's new session. */
  attachAll: (sessionId: string) => void;
  /** The tab's session went: every feed waits for the next one. */
  detachAll: () => void;
}

interface FeedEntry {
  id: string;
  feed: RealtimeFeed;
  /** Counts the attachments, so the answer of a superseded one is ignored. */
  attempt: number;
  retry?: ReturnType<typeof setTimeout>;
}

const createFeedId = (): string =>
  `feed:${
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }`;

const isAttached = async (response: Response): Promise<boolean> => {
  if (!response.ok) return false;
  try {
    const answer: unknown = await response.json();
    return isRecord(answer) && answer.ok === true;
  } catch {
    return false;
  }
};

const postFeed = (
  url: string,
  sessionId: string,
  body: JsonObject,
): Promise<Response> =>
  fetch(url, {
    method: "POST",
    headers: {
      [SESSION_HEADER]: sessionId,
      "content-type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

/**
 * The feeds of one tab: each is attached to every session the tab opens,
 * asked again after a refusal while that session lasts, and closed on the
 * session when the tab stops following it. A session that ends takes its
 * feeds with it on the backend.
 *
 * @internal
 */
export function createRealtimeFeeds(
  options: RealtimeFeedsOptions,
): RealtimeFeeds {
  const entries = new Map<string, FeedEntry>();
  let sessionId: string | undefined;

  const attach = (entry: FeedEntry, forSession: string): void => {
    clearTimeout(entry.retry);
    entry.retry = undefined;
    entry.attempt += 1;
    const attempt = entry.attempt;
    const isCurrent = () =>
      entries.get(entry.id) === entry &&
      sessionId === forSession &&
      entry.attempt === attempt;
    const settle = (isOk: boolean) => {
      if (!isCurrent()) return;
      if (isOk) {
        entry.feed.onConnection?.(true);
        return;
      }
      entry.retry = setTimeout(() => {
        if (isCurrent()) attach(entry, forSession);
      }, FEED_RETRY_MS);
    };
    postFeed(entry.feed.url, forSession, {
      ...entry.feed.body,
      feed: entry.id,
    })
      .then(isAttached)
      .then(settle, () => settle(false));
  };

  const follow = (feed: RealtimeFeed): FollowedFeed => {
    const entry: FeedEntry = { id: createFeedId(), feed, attempt: 0 };
    const unsubscribe = options.subscribe(entry.id, ({ type, payload }) => {
      if (isString(type) && isJsonObject(payload)) feed.onEvent(type, payload);
    });
    entries.set(entry.id, entry);
    if (sessionId) attach(entry, sessionId);
    return {
      reattach: () => {
        if (entries.get(entry.id) === entry && sessionId) {
          attach(entry, sessionId);
        }
      },
      stop: () => {
        if (entries.get(entry.id) !== entry) return;
        entries.delete(entry.id);
        clearTimeout(entry.retry);
        unsubscribe();
        if (!sessionId) return;
        postFeed(`${options.baseUrl}${FEED_CLOSE_PATH}`, sessionId, {
          feed: entry.id,
        }).catch(() => undefined);
      },
    };
  };

  return {
    follow,
    attachAll: (next) => {
      sessionId = next;
      for (const entry of entries.values()) attach(entry, next);
    },
    detachAll: () => {
      const hadSession = sessionId !== undefined;
      sessionId = undefined;
      for (const entry of entries.values()) {
        clearTimeout(entry.retry);
        entry.retry = undefined;
        entry.attempt += 1;
        if (hadSession) entry.feed.onConnection?.(false);
      }
    },
  };
}
