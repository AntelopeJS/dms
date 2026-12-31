import {
  computed,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { isReducedMotionActive } from "../../../utils/reducedMotion";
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

/** How long the frame has, from the moment it was handed the render of the page opened, to acknowledge it drawn before it is shown anyway: a frame that failed to draw it never does. */
const DRAWN_ACK_TIMEOUT_MS = 2_000;
const FRAME_SHOWN_CLASS =
  "opacity-100 transition-opacity duration-150 motion-reduce:transition-none";

/** What the page view's activation is driven by. */
interface ActivationOptions {
  /** What the frame is to draw, from `activationScope`; undefined while the Overview shows. */
  scope: Readonly<Ref<string | undefined>>;
  /** The URL the frame loads: a page opened in another document renders behind its capture, since that document drew nothing yet. */
  document: Readonly<Ref<string>>;
  /** The image of the page to open that matches what the frame is to draw, if there is one. */
  capture: Readonly<Ref<PageCapture | undefined>>;
  /** Whether a page or the module store is asked for, as the URL names one: the frame boots at once, before the state that holds the page arrived. */
  isRequested: Readonly<Ref<boolean>>;
  /** Whether the Overview has every page drawn, or given up on it: the frame boots once it is idle. */
  isSettled: Readonly<Ref<boolean>>;
  /** Whether another view is drawn over the page view, the DB explorer: the frame drops its document meanwhile, and the page renders again behind its capture once the view is gone. */
  isObscured: Readonly<Ref<boolean>>;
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
 * a warm frame. A page opened from the Overview renders: its capture shows in
 * the frame's place at once, and the frame, which may still draw a page that
 * is no longer current, is not seen. A page opened while another is drawn
 * swaps: the frame keeps showing the drawn page, with no image over it, until
 * the new one is drawn. Once the frame acknowledges the render drawn
 * ({@link ActivationEvent}, `acknowledge`), it fades in over the image, which
 * goes when the frame is opaque; a frame that never acknowledges is shown
 * {@link DRAWN_ACK_TIMEOUT_MS} after it was handed the render (`posted`), so
 * a render still waiting for its data never uncovers the page drawn before.
 * A page with no capture shows nothing in the frame's place until the frame
 * fades in. While another view is drawn over the page view, the frame has no
 * document, so it holds no memory there; once the view is gone, the page
 * renders in a new document, behind its capture.
 */
export function useMockupActivation(options: ActivationOptions) {
  const state = shallowRef<Activation>({ phase: "idle" });
  const acknowledged = shallowRef<Activation>();
  const isCovered = ref(false);
  const isBooted = ref(false);
  let uncover: ReturnType<typeof setTimeout> | undefined;
  let grace: ReturnType<typeof setTimeout> | undefined;
  let cancelIdle: (() => void) | undefined;

  function send(event: ActivationEvent): void {
    state.value = nextActivation(state.value, event);
  }

  watch(
    [options.scope, options.document, options.isObscured],
    ([scope, document, isObscured]) =>
      send(
        scope === undefined || isObscured
          ? { type: "close" }
          : { type: "open", scope, document },
      ),
    { immediate: true },
  );

  function armGrace(scope: string): void {
    clearTimeout(grace);
    grace = setTimeout(
      () => send({ type: "drawn", scope }),
      DRAWN_ACK_TIMEOUT_MS,
    );
  }
  watch(
    state,
    (now, before) => {
      clearTimeout(uncover);
      clearTimeout(grace);
      if (now.phase === "rendering") {
        isCovered.value = true;
        return;
      }
      if (now.phase === "swapping") {
        armGrace(now.scope);
        isCovered.value = false;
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
    /** The frame acknowledged the render of the page `scope` names drawn: one of another scope than the page opened, as a late one of the page before, changes nothing. */
    acknowledge: (scope: string): void => {
      send({ type: "drawn", scope });
      const now = state.value;
      if (now.phase === "drawn" && now.scope === scope)
        acknowledged.value = now;
    },
    /** Whether the frame acknowledged the page open drawn, even after it was shown {@link DRAWN_ACK_TIMEOUT_MS} without it: a picture taken from then shows the page. */
    isAcknowledged: computed(() => acknowledged.value === state.value),
    /** The frame was handed the render of the page `scope` names: from now it has {@link DRAWN_ACK_TIMEOUT_MS} to acknowledge it. */
    posted: (scope: string): void => {
      const now = state.value;
      if (
        (now.phase !== "rendering" && now.phase !== "swapping") ||
        now.scope !== scope
      )
        return;
      armGrace(scope);
    },
    /** Whether the frame is to be seen: from the moment it acknowledged the page's render drawn, and while it swaps one page for another, which it keeps showing the page drawn before. */
    isFrameShown: computed(
      () => state.value.phase === "drawn" || state.value.phase === "swapping",
    ),
    /** Whether the frame takes clicks: only once it drew the page open, never while it still shows the page before. */
    isFrameInteractive: computed(() => state.value.phase === "drawn"),
    /** The classes of the frame: opaque once shown, and deaf to the pointer until it takes clicks. */
    frameClass: computed(() => {
      const phase = state.value.phase;
      if (phase === "drawn") return FRAME_SHOWN_CLASS;
      if (phase === "swapping")
        return `${FRAME_SHOWN_CLASS} pointer-events-none`;
      return "pointer-events-none opacity-0";
    }),
    /** The image shown in the frame's place: while the page renders, and until the frame is opaque over it. */
    image: computed(() =>
      isCovered.value ? options.capture.value : undefined,
    ),
    /** Whether the frame has its document: a page is open, or the Overview settled and the browser is idle, and no view is drawn over the page view. */
    hasDocument: computed(() => isBooted.value && !options.isObscured.value),
  };
}

/** The activation of the page view. */
export type MockupActivation = ReturnType<typeof useMockupActivation>;
