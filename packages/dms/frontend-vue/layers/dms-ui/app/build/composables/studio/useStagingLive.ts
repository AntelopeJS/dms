import { onBeforeUnmount } from "vue";
import type { FeedPayload } from "../../../../../dms-core/app/entries/utils/realtimeFeeds";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import {
  type LiveCursor,
  type LivePlace,
  parseCursorList,
} from "../../customer-file/customerLive";
import { liveEndpoint } from "../../customer-file/customerStaging";
import { detach } from "../detach";

/** The least time between two places of the member's cursor the Studio sends. */
const CURSOR_PACE_MS = 100;

/** How often the Studio sends again where the member's cursor rests, so the other members keep it. */
const CURSOR_KEEPALIVE_MS = 20_000;

/** How long a cursor stays without news before the Studio drops it, as the staging does. */
const CURSOR_TTL_MS = 60_000;

const SESSION_HEADER = "x-realtime-session";

export interface StagingLiveHandlers {
  /** The other members' cursors, all of them, each time one changes. */
  onCursors: (cursors: LiveCursor[]) => void;
  /** What the members wrote, as a reload reads it, on attach and after each write. */
  onFeedback: (payload: FeedPayload) => void;
  /** The connection came back after it was lost. */
  onReconnect: () => void;
}

/**
 * Follows the mockup `name` live on the staging, once `start` names the
 * version the member looks at first, on a feed of the tab's realtime session:
 * the cursors of the other members of the workspace on the version the
 * member looks at, and what they write. `point` passes on where the member
 * points, at most once in {@link CURSOR_PACE_MS}, and again every
 * {@link CURSOR_KEEPALIVE_MS} while it rests.
 */
export function useStagingLive(name: string, handlers: StagingLiveHandlers) {
  const realtime = useUserRealtime();
  const { $authFetch } = useAuthFetch();
  const baseURL = useDmsRuntimeConfig().public.dms?.baseURL?.replace(
    /\/+$/,
    "",
  );
  const body = { version: 0 };
  const cursors = new Map<string, { cursor: LiveCursor; at: number }>();
  let hasConnected = false;
  let place: LivePlace | undefined;
  let sentAt = 0;
  let pace: ReturnType<typeof setTimeout> | undefined;

  const showCursors = () =>
    handlers.onCursors([...cursors.values()].map(({ cursor }) => cursor));

  function takeCursors(payload: FeedPayload): void {
    const at = Date.now();
    if (payload.reset === true) cursors.clear();
    for (const cursor of parseCursorList(payload.cursors)) {
      cursors.set(cursor.id, { cursor, at });
    }
    const gone = Array.isArray(payload.gone)
      ? payload.gone.filter(isString)
      : [];
    for (const id of gone) cursors.delete(id);
    showCursors();
  }

  let followed: ReturnType<typeof realtime.follow> | undefined;

  function start(version: number): void {
    body.version = version;
    followed ??= realtime.follow({
      url: `${baseURL ?? ""}${liveEndpoint(name, "/feed")}`,
      body,
      onEvent: (type, payload) => {
        if (type === "cursors") takeCursors(payload);
        if (type === "feedback") handlers.onFeedback(payload);
      },
      onConnection: (isConnected) => {
        if (!isConnected) return;
        if (hasConnected) handlers.onReconnect();
        hasConnected = true;
      },
    });
  }

  async function send(): Promise<void> {
    clearTimeout(pace);
    pace = undefined;
    const sessionId = realtime.sessionId.value;
    if (!place || !sessionId) return;
    sentAt = Date.now();
    await $authFetch(liveEndpoint(name, "/cursor"), {
      method: "PUT",
      body: place,
      headers: { [SESSION_HEADER]: sessionId },
    }).catch(() => undefined);
  }

  function point(next: LivePlace): void {
    body.version = next.version;
    place = next;
    const wait = sentAt + CURSOR_PACE_MS - Date.now();
    if (wait <= 0) detach(send());
    else pace ??= setTimeout(() => detach(send()), wait);
  }

  const keepalive = setInterval(() => {
    if (Date.now() - sentAt >= CURSOR_KEEPALIVE_MS) detach(send());
    const stale = [...cursors].filter(
      ([, { at }]) => Date.now() - at > CURSOR_TTL_MS,
    );
    for (const [id] of stale) cursors.delete(id);
    if (stale.length > 0) showCursors();
  }, CURSOR_KEEPALIVE_MS / 2);

  onBeforeUnmount(() => {
    clearInterval(keepalive);
    clearTimeout(pace);
    followed?.stop();
  });

  return { start, point };
}
