import {
  attachSessionFeed,
  detachSessionFeed,
  type FeedTarget,
} from "../realtime";
import type { MockupOwnerController } from "./owner-controller";

/** Attaches the feed that `stop` ends to its session, and ends it once the caller of `route` loses the access it was opened with. */
function attachCheckedFeed(
  route: MockupOwnerController,
  { sessionId, feed }: FeedTarget,
  stop: () => void,
): boolean {
  const stopChecks = route.watchAccess(() =>
    detachSessionFeed(sessionId, feed),
  );
  return attachSessionFeed(sessionId, feed, () => {
    stopChecks();
    stop();
  });
}

/**
 * Keeps on the feed `target` what `follow` subscribes to. The feed is attached
 * before `follow` answers, so a close its tab sends meanwhile ends it. Answers
 * whether the feed is open, or undefined when there is nothing to follow.
 */
export async function followOnFeed(
  route: MockupOwnerController,
  target: FeedTarget,
  follow: () => Promise<(() => void) | undefined>,
): Promise<boolean | undefined> {
  const closed = new AbortController();
  let stop: (() => void) | undefined;
  const isAttached = attachCheckedFeed(route, target, () => {
    closed.abort();
    stop?.();
  });
  if (!isAttached) return false;
  try {
    stop = await follow();
  } finally {
    if (!stop && !closed.signal.aborted) {
      detachSessionFeed(target.sessionId, target.feed);
    }
  }
  if (!stop) return undefined;
  if (closed.signal.aborted) stop();
  return !closed.signal.aborted;
}
