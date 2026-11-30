import {
  computed,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { isReducedMotionActive } from "../../../utils/reducedMotion";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import { sameBlockRects } from "../../utils/blockPreviewRects";
import {
  ACTIVATION_FADE_MS,
  nextActivation,
  type Activation,
  type ActivationEvent,
} from "../../utils/mockupActivation";
import type { PageCapture } from "../../utils/mockupCaptures";

/** How long the browser may take to find the Overview idle before the page view's frame boots anyway. */
const IDLE_BOOT_TIMEOUT_MS = 3_000;

/** How long a browser without idle callbacks waits, once the Overview settled, before the frame boots. */
const IDLE_BOOT_FALLBACK_MS = 300;

/** How long the frame has to report a layout of the page, one that lists blocks and is not the one it reported for the page before, before it is shown anyway: a page with no block never reports one. */
const LAYOUT_GRACE_MS = 2_000;

/** What the page view's activation is driven by. */
interface ActivationOptions {
  /** What the frame is to draw, from `activationScope`; undefined while the Overview shows. */
  scope: Readonly<Ref<string | undefined>>;
  /** Where each block of the page sits, as the frame last reported it: a new list with each report. */
  layout: Readonly<Ref<readonly PreviewBlockRect[]>>;
  /** The image of the page to open that matches what the frame is to draw, if there is one. */
  capture: Readonly<Ref<PageCapture | undefined>>;
  /** Whether a page is asked for, as the URL names one: the frame boots at once, before the state that holds the page arrived. */
  isRequested: Readonly<Ref<boolean>>;
  /** Whether the Overview has every page drawn, or given up on it: the frame boots once it is idle. */
  isSettled: Readonly<Ref<boolean>>;
}

/** Calls `task` when the browser is idle, and answers the call that takes it back. */
function whenIdle(task: () => void): () => void {
  if ("requestIdleCallback" in window) {
    const handle = window.requestIdleCallback(task, {
      timeout: IDLE_BOOT_TIMEOUT_MS,
    });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = setTimeout(task, IDLE_BOOT_FALLBACK_MS);
  return () => clearTimeout(handle);
}

/**
 * Opening a page, as a state machine rather than a set of flags
 * ({@link Activation}): the page view's frame is booted once, in idle time
 * once the Overview settled, and then kept, so opening a page is a render to
 * a warm frame. While that render lays out, the page's capture shows in the
 * frame's place at once, and the frame, which may still draw the page it
 * drew last, is not seen. Once the frame reports the render laid out, it
 * fades in over the image, which goes when the frame is opaque. A page with
 * no capture shows nothing in the frame's place until the frame fades in.
 */
export function useMockupActivation(options: ActivationOptions) {
  const state = shallowRef<Activation>({ phase: "idle" });
  const isCovered = ref(false);
  const isBooted = ref(false);
  let uncover: ReturnType<typeof setTimeout> | undefined;
  let grace: ReturnType<typeof setTimeout> | undefined;
  let seen: readonly PreviewBlockRect[] = options.layout.value;
  let cancelIdle: (() => void) | undefined;

  function send(event: ActivationEvent): void {
    state.value = nextActivation(state.value, event);
  }

  watch(
    options.scope,
    (scope) =>
      send(scope === undefined ? { type: "close" } : { type: "open", scope }),
    { immediate: true },
  );
  watch(options.layout, (blocks) => {
    if (blocks.length > 0 && !sameBlockRects(blocks, seen)) {
      send({ type: "laid-out" });
    }
  });
  watch(
    state,
    (now, before) => {
      clearTimeout(uncover);
      clearTimeout(grace);
      if (now.phase === "rendering") {
        isCovered.value = true;
        seen = options.layout.value;
        grace = setTimeout(() => send({ type: "laid-out" }), LAYOUT_GRACE_MS);
        return;
      }
      if (
        now.phase === "drawn" &&
        before?.phase === "rendering" &&
        !isReducedMotionActive()
      ) {
        uncover = setTimeout(() => {
          isCovered.value = false;
        }, ACTIVATION_FADE_MS);
        return;
      }
      isCovered.value = false;
    },
    { immediate: true },
  );
  watch(
    [options.isRequested, options.isSettled],
    ([isRequested, isSettled]) => {
      if (isBooted.value) return;
      if (isRequested) {
        isBooted.value = true;
        return;
      }
      if (isSettled && !cancelIdle) {
        cancelIdle = whenIdle(() => {
          isBooted.value = true;
        });
      } else if (!isSettled) {
        cancelIdle?.();
        cancelIdle = undefined;
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    clearTimeout(uncover);
    clearTimeout(grace);
    cancelIdle?.();
  });

  return {
    phase: computed(() => state.value.phase),
    /** Whether the frame is to be seen: from the moment it reported the page laid out. */
    isFrameShown: computed(() => state.value.phase === "drawn"),
    /** The image shown in the frame's place: while the page renders, and until the frame is opaque over it. */
    image: computed(() =>
      isCovered.value ? options.capture.value : undefined,
    ),
    /** Whether the frame has its document: a page is open, or the Overview settled and the browser is idle. */
    isBooted,
  };
}

/** The activation of the page view. */
export type MockupActivation = ReturnType<typeof useMockupActivation>;
