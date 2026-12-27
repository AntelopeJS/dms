import { pageRoutePath } from "#dms-core/app/utils/pageRoutes";
import {
  onPageBlocksRefresh,
  waitForPageBlocksRefresh,
} from "#dms-ui/app/utils/blockRefresh";
import { onBeforeMount, onScopeDispose } from "vue";
import { NotificationEvents } from "./types/events";
import { unreadToneWith } from "../../build/components/pages/settings/notification/notificationDisplay";

/** Icon well colour a sender may set on a notification. */
export type NotificationTone =
  "neutral" | "primary" | "success" | "warning" | "error";

export interface UserNotification {
  _id: string;
  userId: string;
  icon?: string;
  title: string;
  description?: string;
  params: Record<string, string | number> | null;
  linkTo: string | null;
  isRead: boolean;
  categoryId: string;
  subjectId?: string;
  tone?: NotificationTone | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * The whole feed's totals, with the tone of the unread badge (the header
 * bell, the Notifications entry): the most important unread notification's,
 * which the server weighs as the inbox draws it.
 */
export interface FeedCounts {
  all: number;
  unread: number;
  unreadTone?: NotificationTone;
}

/**
 * What a write on the feed answers (marking read or unread, deleting), and
 * what its realtime event carries: the whole feed's counts after it.
 */
interface FeedWriteResult {
  counts?: FeedCounts;
}

const API_BASE = pageRoutePath("/settings/user/notifications");
const BELL_COUNTS_DATA_KEY = "dms-notification-bell-counts";
const NOTIFICATION_COMPONENT_ID = "global-notifications";
const NOTIFICATIONS_PAGE_SIZE = 20;

const buildListUrl = (offset: number) =>
  `${API_BASE}/list?limit=${NOTIFICATIONS_PAGE_SIZE}&offset=${offset}`;

const useFeedState = () => {
  const unreadCount = useDmsState<number>(
    "notifications-unread-count",
    () => 0,
  );
  const unreadTone = useDmsState<NotificationTone | undefined>(
    "notifications-unread-tone",
    () => undefined,
  );

  const areCountsLoaded = useDmsState<boolean>(
    "notifications-counts-loaded",
    () => false,
  );
  const unreadPreview = useDmsState<UserNotification[]>(
    "notifications-unread-preview",
    () => [],
  );
  const notifications = useDmsState<UserNotification[]>(
    "notifications-list",
    () => [],
  );
  const listGeneration = useDmsState<number>(
    "notifications-list-generation",
    () => 0,
  );
  const hasMore = useDmsState<boolean>("notifications-has-more", () => true);

  const feedGeneration = useDmsState<number>(
    "notifications-feed-generation",
    () => 0,
  );

  const resetFeed = () => {
    feedGeneration.value++;
    listGeneration.value++;
    notifications.value = [];
    unreadPreview.value = [];
    hasMore.value = true;
    unreadCount.value = 0;
    unreadTone.value = undefined;
    areCountsLoaded.value = false;
  };

  return {
    unreadCount,
    unreadTone,
    areCountsLoaded,
    unreadPreview,
    notifications,
    listGeneration,
    hasMore,
    feedGeneration,
    resetFeed,
  };
};

const useNotificationFeed = () => {
  const { $authFetch } = useAuthFetch();
  const { sendComponentEvent } = useComponentEvent();
  const state = useFeedState();
  const {
    unreadCount,
    unreadTone,
    areCountsLoaded,
    unreadPreview,
    notifications,
    feedGeneration,
  } = state;

  const lists = [notifications, unreadPreview];

  const setReadState = (ids: string[], isRead: boolean) => {
    const idsSet = new Set(ids);
    for (const list of lists) {
      list.value = list.value.map((n) =>
        idsSet.has(n._id) ? { ...n, isRead } : n,
      );
    }
  };

  const setAllRead = () => {
    for (const list of lists) {
      list.value = list.value.map((n) => ({ ...n, isRead: true }));
    }
    unreadPreview.value = [];
  };

  const removeFromLists = (ids: string[]) => {
    const idsSet = new Set(ids);
    for (const list of lists) {
      list.value = list.value.filter((n) => !idsSet.has(n._id));
    }
  };

  const emitRead = (ids: string[]) => {
    for (const notificationId of ids) {
      sendComponentEvent(
        NotificationEvents.NOTIFICATION_READ,
        NOTIFICATION_COMPONENT_ID,
        { notificationId },
      );
    }
  };

  const emitCount = () => {
    sendComponentEvent(
      NotificationEvents.COUNT_CHANGED,
      NOTIFICATION_COMPONENT_ID,
      { count: unreadCount.value },
    );
  };

  const applyFeedCounts = (counts: FeedCounts) => {
    unreadCount.value = counts.unread;
    unreadTone.value = counts.unread > 0 ? counts.unreadTone : undefined;
  };

  const readBellCounts = (signal?: AbortSignal) =>
    $authFetch<FeedCounts>(`${API_BASE}/counts`, { signal });

  const applyBellCounts = (counts: FeedCounts | undefined) => {
    if (counts) applyFeedCounts(counts);
    areCountsLoaded.value = true;
  };

  const fetchBellCounts = async () => {
    const generation = feedGeneration.value;
    const isCurrent = () => generation === feedGeneration.value;
    try {
      const counts = await readBellCounts();
      if (isCurrent()) applyBellCounts(counts);
    } finally {
      if (isCurrent()) areCountsLoaded.value = true;
    }
  };

  const fetchUnreadPreview = async () => {
    const generation = feedGeneration.value;
    const data = await $authFetch<UserNotification[]>(
      `${API_BASE}/unread-preview`,
    );
    if (data && generation === feedGeneration.value) {
      unreadPreview.value = data;
    }
  };

  const takeWriteCounts = async (counts: FeedCounts | undefined) => {
    if (counts) applyBellCounts(counts);
    else await fetchBellCounts();
  };

  return {
    ...state,
    $authFetch,
    sendComponentEvent,
    setReadState,
    setAllRead,
    removeFromLists,
    emitRead,
    emitCount,
    fetchBellCounts,
    readBellCounts,
    applyBellCounts,
    fetchUnreadPreview,
    takeWriteCounts,
  };
};

function createRemoteFeedHandlers(
  feed: ReturnType<typeof useNotificationFeed>,
) {
  const {
    setReadState,
    unreadPreview,
    takeWriteCounts,
    emitRead,
    emitCount,
    setAllRead,
  } = feed;

  const handleRemoteRead = async (ids: string[], counts?: FeedCounts) => {
    if (ids.length === 0) return;
    setReadState(ids, true);
    unreadPreview.value = unreadPreview.value.filter((n) => !n.isRead);
    await takeWriteCounts(counts);
    emitRead(ids);
  };

  const handleRemoteUnread = async (ids: string[], counts?: FeedCounts) => {
    if (ids.length === 0) return;
    setReadState(ids, false);
    await takeWriteCounts(counts);
    emitCount();
  };

  const handleRemoteAllRead = async (counts?: FeedCounts) => {
    setAllRead();
    await takeWriteCounts(counts);
    emitCount();
  };

  return { handleRemoteRead, handleRemoteUnread, handleRemoteAllRead };
}

/**
 * Shared notification state of the header bell (unread count and tone,
 * popover feed) and of the settings navigation; the settings inbox is a
 * table view of its own (`dms:inbox`), which lists the feed again when these
 * counts change.
 *
 * The bell and the Notifications entry show the same badge: `unreadCount`,
 * the whole feed's unread total, in `unreadTone`. Opening the bell changes
 * neither; a notification leaves the count once opened or marked read.
 *
 * A write takes the counts it answers or its event carries, twice changing
 * nothing; from a server that sends none, they are read.
 *
 * A notification pushed in real time is counted and its tone weighed into the
 * badge here, without asking the server: a broadcast would otherwise have every
 * open tab fetch the counts at once.
 */
export const useNotifications = () => {
  const feed = useNotificationFeed();
  const {
    $authFetch,
    sendComponentEvent,
    unreadCount,
    unreadTone,
    areCountsLoaded,
    unreadPreview,
    notifications,
    listGeneration,
    hasMore,
    setReadState,
    removeFromLists,
    emitRead,
    emitCount,
    fetchBellCounts,
    readBellCounts,
    applyBellCounts,
    takeWriteCounts,
  } = feed;

  const fetchNotifications = async (reset = false) => {
    if (reset) {
      listGeneration.value++;
      notifications.value = [];
      hasMore.value = true;
    }

    const generation = listGeneration.value;
    const data = await $authFetch<UserNotification[]>(
      buildListUrl(notifications.value.length),
    );

    if (data && generation === listGeneration.value) {
      const listed = new Set(notifications.value.map((n) => n._id));
      notifications.value = [
        ...notifications.value,
        ...data.filter((n) => !listed.has(n._id)),
      ];
      hasMore.value = data.length === NOTIFICATIONS_PAGE_SIZE;
    }
  };

  const markAsRead = async (notificationId: string) => {
    const { counts } = await $authFetch<FeedWriteResult>(
      `${API_BASE}/mark-read/${notificationId}`,
      { method: "PUT" },
    );
    setReadState([notificationId], true);
    unreadPreview.value = unreadPreview.value.filter((n) => !n.isRead);
    await takeWriteCounts(counts);
    emitRead([notificationId]);
  };

  const markAsUnread = async (notificationId: string) => {
    const { counts } = await $authFetch<FeedWriteResult>(
      `${API_BASE}/mark-unread/${notificationId}`,
      { method: "PUT" },
    );
    setReadState([notificationId], false);
    await takeWriteCounts(counts);
    emitCount();
  };

  const deleteNotification = async (notificationId: string) => {
    const { counts } = await $authFetch<FeedWriteResult>(
      `${API_BASE}/delete/${notificationId}`,
      { method: "DELETE" },
    );
    removeFromLists([notificationId]);
    await takeWriteCounts(counts);

    sendComponentEvent(
      NotificationEvents.NOTIFICATION_DELETED,
      NOTIFICATION_COMPONENT_ID,
      { notificationId },
    );
  };

  const { handleRemoteRead, handleRemoteUnread, handleRemoteAllRead } =
    createRemoteFeedHandlers(feed);

  const handleIncomingNotification = (incoming: UserNotification) => {
    const isAlreadyKnown = notifications.value.some(
      (n) => n._id === incoming._id,
    );
    if (isAlreadyKnown) return;
    notifications.value = [incoming, ...notifications.value];
    unreadPreview.value = [incoming, ...unreadPreview.value];
    if (!incoming.isRead) unreadCount.value += 1;
    unreadTone.value = unreadToneWith(unreadTone.value, incoming);
    sendComponentEvent(
      NotificationEvents.NOTIFICATION_RECEIVED,
      NOTIFICATION_COMPONENT_ID,
      { notification: incoming },
    );
    emitCount();
  };

  return {
    unreadCount,
    unreadTone,
    areCountsLoaded,
    unreadPreview,
    notifications,
    hasMore,
    fetchBellCounts,
    readBellCounts,
    applyBellCounts,
    fetchUnreadPreview: feed.fetchUnreadPreview,
    fetchNotifications,
    markAsRead,
    markAsUnread,
    deleteNotification,
    resetFeed: feed.resetFeed,
    handleIncomingNotification,
    handleRemoteRead,
    handleRemoteUnread,
    handleRemoteAllRead,
  };
};

/**
 * The header bell's counts (the unread total and its tone) for the chrome
 * drawing the bell, called in its setup: read with the page for a signed-in
 * user, so a server render shows the badge, and the bell's state starts from
 * the same counts in the browser before anything renders them. The browser
 * neither asks again nor sees them move as it hydrates (which the inbox would
 * take for a new notification and list again). The bell then keeps them
 * current (realtime, its own refreshes, `refreshPageBlocks()`), and an event of
 * the page's topics leaves them alone.
 */
export function useRenderedBellCounts(): void {
  const notifications = useNotifications();
  if (
    !useDmsUserSession().loggedIn.value ||
    notifications.areCountsLoaded.value
  )
    return;
  const read = useApiData<FeedCounts>(
    BELL_COUNTS_DATA_KEY,
    async ({ signal }) => {
      const counts = await notifications.readBellCounts(signal);
      notifications.applyBellCounts(counts);
      return counts;
    },
    { refreshOnPageRefresh: false },
  );

  if (!import.meta.env.SSR) {
    renderedBellCountsRead = Promise.resolve(read).then(
      () => undefined,
      () => undefined,
    );
    onScopeDispose(
      onPageBlocksRefresh((event) =>
        waitForPageBlocksRefresh(event, read.refresh()),
      ),
    );
  }
  onBeforeMount(() => {
    if (read.data.value) notifications.applyBellCounts(read.data.value);
  });
}

/** The browser's last `useRenderedBellCounts` read, settled or not. */
let renderedBellCountsRead: Promise<void> | undefined;

/** Waits for the counts `useRenderedBellCounts` reads, if it reads any. */
export function settledRenderedBellCounts(): Promise<void> | undefined {
  return renderedBellCountsRead;
}
