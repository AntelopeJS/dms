import {
  computed,
  getCurrentScope,
  onMounted,
  onScopeDispose,
  shallowRef,
  watch,
  type ComputedRef,
} from "vue";
import {
  currentPageLive,
  isServerPageLive,
} from "../../build/composables/live/currentPageLive";
import type { LiveEvent } from "../../build/composables/live/missedTally";
import type { PageLiveController } from "../../build/composables/live/pageLiveController";
import type { PageLiveNote, PageLiveNoteInput } from "#dms-core/app/types/live";

/** The Live / Pause state of the page on screen, for a module's component. */
export interface PageLiveState {
  /** The page declares `live`: it has a Live / Pause state at all. */
  isEnabled: ComputedRef<boolean>;
  /** The page's data follows its events: Live, or a page without `live`. */
  isLive: ComputedRef<boolean>;
  /** The page is paused: its blocks request nothing on their events. */
  isPaused: ComputedRef<boolean>;
  /**
   * Why the page paused by itself: a hold's reason, or its tab hidden in the
   * background. `null` while live, and while paused by the user.
   */
  pauseReason: ComputedRef<PageLiveNote | null>;
  pause: () => void;
  /**
   * Leaves the pause: each block that missed an event refetches once. It also
   * lifts the holds of the moment, until their component releases them.
   */
  resume: () => void;
  toggle: () => void;
  /**
   * Holds the page paused for a reason, until `release()` or until the
   * component goes: while the user types in a form whose results the live
   * data would move, say. The toggle reads "Paused · <reason>"; give an i18n
   * key prefixed with `$` (`hold("$api.live.typing_in_tester")`). Calling it
   * again changes the reason. The page resumes once nothing holds it, unless
   * the user paused it.
   */
  hold: (reason: PageLiveNoteInput) => void;
  /** Drops this component's hold, if it holds the page. */
  release: () => void;
  /** When the page last read its data (ms since the epoch), `null` without `live`. */
  lastUpdatedAt: ComputedRef<number | null>;
  /**
   * What the page missed since the pause, in published rows: a message's
   * `payload.ids` count once per row, its `payload.count` as that many, any
   * other message as one.
   */
  missedCount: ComputedRef<number>;
  /** The breakdown of what was missed, as `setMissedDetail` gave it. */
  missedDetail: ComputedRef<PageLiveNote | null>;
  /**
   * Gives the toggle a breakdown of what was missed, shown after the count
   * ("Paused · 40 new requests · 2 in 5xx"): a component tallies what it
   * cares about from `onMissed` and says it here, e.g.
   * `setMissedDetail({ text: "$api.live.in_5xx", params: { count: 2 }, tone: "error" })`.
   * Cleared on resume; `null` clears it.
   */
  setMissedDetail: (detail: PageLiveNoteInput | null) => void;
  /**
   * Calls `handler` once with each event `missedCount` counts, until the
   * component goes. That includes an event received just before the pause
   * that no block had read yet, which `useRealtimeTopic` handed over while
   * the page was still live. It hears every topic the page's blocks follow, so
   * check `event.topic`.
   */
  onMissed: (handler: (event: LiveEvent) => void) => void;
  /** The realtime stream is down and the page reads its blocks on a clock. */
  isPolling: ComputedRef<boolean>;
}

/**
 * Follows the Live / Pause state of the page on screen (see the page option
 * `live` and the `LiveToggle()` block), so a custom block stays in step with
 * the built-in ones without reading the DOM: stop a client-side ticker while
 * paused, show what was missed, offer its own switch, hold the page while the
 * user types.
 *
 * On a page without `live`, `isEnabled` is false, the page reads as live and
 * never paused, and its actions do nothing. A server render reads the page as
 * live and never paused too, but `isEnabled` says whether it declares `live`:
 * the browser hydrates the page's blocks with its controller installed, so
 * the server draws them as it will. The rest of the state is born in the
 * browser (the realtime stream, the page's reads, a pause): a component
 * hydrating the server's HTML reads it as the server did (live, not polling,
 * never read, nothing missed) until its own `onMounted`, then follows the
 * page. A component mounted afresh, after a client navigation, reads the page
 * at once.
 *
 * ```ts
 * const { isPaused, missedCount, resume, hold, release } = usePageLive();
 * ```
 *
 * A component that refetches on its own realtime topic need not read it:
 * `usePageLiveRefresh` gates its refresh as the built-in blocks with a
 * `realtimeTopic` are.
 */
export function usePageLive(): PageLiveState {
  const isHydrating = shallowRef(isDmsHydrating());
  if (isHydrating.value) onMounted(() => (isHydrating.value = false));
  const shown = () => (isHydrating.value ? null : currentPageLive());
  const isPaused = computed(() => shown()?.isPaused.value ?? false);
  const hold = usePageLiveHold();
  const isServerLive = isServerPageLive();
  return {
    isEnabled: computed(() => currentPageLive() !== null || isServerLive),
    isLive: computed(() => !isPaused.value),
    isPaused,
    pauseReason: computed(() => shown()?.pauseReason.value ?? null),
    pause: () => currentPageLive()?.pause(),
    resume: () => currentPageLive()?.resume(),
    toggle: () => currentPageLive()?.toggle(),
    hold: hold.hold,
    release: hold.release,
    lastUpdatedAt: computed(() => shown()?.lastUpdatedAt.value ?? null),
    missedCount: computed(() => shown()?.missedCount.value ?? 0),
    missedDetail: computed(() => shown()?.missedDetail.value ?? null),
    setMissedDetail: (detail) => currentPageLive()?.setMissedDetail(detail),
    onMissed: followMissedEvents,
    isPolling: computed(() => shown()?.isPolling.value ?? false),
  };
}

function followMissedEvents(handler: (event: LiveEvent) => void): void {
  watch(
    currentPageLive,
    (controller, _previous, onCleanup) => {
      if (controller) onCleanup(controller.onMissed(handler));
    },
    { immediate: true, flush: "sync" },
  );
}

interface PageLiveHold {
  hold: (reason: PageLiveNoteInput) => void;
  release: () => void;
}

function usePageLiveHold(): PageLiveHold {
  const owner = Symbol("page-live-hold");
  let holder: PageLiveController | null = null;
  const release = () => {
    holder?.release(owner);
    holder = null;
  };
  if (getCurrentScope()) onScopeDispose(release);
  return {
    hold: (reason) => {
      const controller = currentPageLive();
      if (holder !== controller) release();
      holder = controller;
      controller?.hold(owner, reason);
    },
    release,
  };
}
