import {
  inject,
  type InjectionKey,
  onBeforeUnmount,
  onMounted,
  type Ref,
  watch,
} from "vue";
import { hasChangedSince } from "../../../../../dms-core/app/entries/utils/pageSubscription";
import { useRealtimeTopic } from "../../../../../dms-core/app/composables/realtime/useRealtimeTopic";
import {
  type RealtimeEvent,
  useUserRealtime,
} from "../../../../../dms-core/app/composables/realtime/useUserRealtime";
import {
  onLivePageBlocksRefresh,
  onPageBlocksRefresh,
  waitForPageBlocksRefresh,
} from "../../../utils/blockRefresh";
import { type LiveGate, useLiveGate } from "../live/currentPageLive";

/** The refresh name of the block being rendered, provided by `RecursiveComponent`. */
export const BLOCK_REFRESH_NAME_KEY: InjectionKey<() => string | undefined> =
  Symbol("dms-block-refresh-name");

/** The topics of the page whose events move a block's data. */
export interface FollowedTopics {
  /** The page's topics, once its session is subscribed to them. */
  pageTopics: Ref<string[]>;
  isFollowed: (topic: string) => boolean;
}

/**
 * Calls `onRefresh` whenever the data behind a block moved without its inputs
 * changing: on each event of one of its realtime topics, and each time the
 * page asks its blocks to refresh (refreshPageBlocks, refreshLivePageBlocks).
 *
 * On a page declared with `live`, the realtime events and the live refreshes
 * go through the page's gate: in Direct at most once per `maxRate`, in Pause
 * not at all — the block counts what it missed and refetches once on resume.
 * A refresh the user asked for (refreshPageBlocks) reads at once, paused or
 * not, and the promise `onRefresh` returns then, if any, is one
 * `refreshPageBlocks()` waits for. One that names blocks reaches those that
 * took the name (`.refreshName()`). The returned gate says what was missed.
 *
 * An event that came after the block's last read, and before the page's session
 * was subscribed to its topic, reached no block: the gate then owes one read.
 * `followed` names the topics of a block that hands the gate events of its own;
 * by default, those of `realtimeTopic`.
 */
export function useRefreshTriggers(
  realtimeTopic: string | string[] | undefined,
  onRefresh:
    (() => void) | (() => Parameters<typeof waitForPageBlocksRefresh>[1]),
  followed = topicsFollowedBy(realtimeTopic),
): LiveGate {
  let pageRefresh: Event | undefined;
  let readAt =
    followed && isDmsHydrating() ? performance.timeOrigin : Date.now();
  const gate = useLiveGate(() => {
    readAt = Date.now();
    const work = onRefresh();
    if (pageRefresh && work) waitForPageBlocksRefresh(pageRefresh, work);
  });
  subscribeRealtimeTopics(realtimeTopic, gate.trigger);
  if (followed) oweUndeliveredEvents(followed, () => readAt, gate);
  subscribePageRefresh(gate, (event) => {
    pageRefresh = event;
    try {
      gate.catchUp();
    } finally {
      pageRefresh = undefined;
    }
  });
  return gate;
}

const topicList = (topic: string | string[] | undefined): string[] =>
  topic ? [topic].flat() : [];

function topicsFollowedBy(
  topic: string | string[] | undefined,
): FollowedTopics | undefined {
  const topics = topicList(topic);
  if (topics.length === 0) return undefined;
  return {
    pageTopics: useUserRealtime().pageTopics,
    isFollowed: (candidate) => topics.includes(candidate),
  };
}

function oweUndeliveredEvents(
  { pageTopics, isFollowed }: FollowedTopics,
  readAt: () => number,
  gate: LiveGate,
): void {
  const oweIfBehind = () => {
    const isBehind = pageTopics.value.some(
      (topic) => isFollowed(topic) && hasChangedSince(topic, readAt()),
    );
    if (isBehind) gate.owe();
  };
  watch(pageTopics, oweIfBehind);
  if (isDmsHydrating()) onMounted(oweIfBehind);
}

function subscribeRealtimeTopics(
  topic: string | string[] | undefined,
  onEvent: (event: RealtimeEvent) => void,
): void {
  for (const entry of topicList(topic)) {
    useRealtimeTopic(entry, (event) => {
      if (!("type" in event)) return;
      onEvent(event);
    });
  }
}

function subscribePageRefresh(
  gate: LiveGate,
  onPageRefresh: (event: Event) => void,
): void {
  const unsubscribes: Array<() => void> = [];
  const refreshName = inject(BLOCK_REFRESH_NAME_KEY, undefined);
  onMounted(() => {
    unsubscribes.push(
      onPageBlocksRefresh(onPageRefresh, refreshName),
      onLivePageBlocksRefresh(gate.trigger),
    );
  });
  onBeforeUnmount(() => unsubscribes.splice(0).forEach((stop) => stop()));
}
