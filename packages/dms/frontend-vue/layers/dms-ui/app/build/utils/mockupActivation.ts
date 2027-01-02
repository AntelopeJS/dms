/** How long the page view's frame takes to fade in over the image of the page it draws, in milliseconds. */
export const ACTIVATION_FADE_MS = 150;

/**
 * What the page view shows of the page being opened. The frame is `idle`
 * while the Overview shows, and `rendering` from the moment a page is opened
 * from the Overview, where the frame holds a page that is no longer current,
 * until the frame acknowledged that page's render drawn, during which the
 * page's capture, when it has one, shows in the frame's place and the frame
 * itself is not seen. It is `drawn` from then. A page opened while another is
 * drawn in the same document is `swapping`: the frame keeps showing the page
 * it drew, in full, until it acknowledged the new page's render drawn, so the
 * switch is invisible. A new document has drawn nothing yet, so a page opened
 * in one renders.
 */
export type Activation =
  | { phase: "idle" }
  | {
      phase: "rendering" | "swapping" | "drawn";
      scope: string;
      document: string;
    };

/**
 * What moves the page view from one {@link Activation} to the next: a page is
 * opened, or what the frame draws changed (`open`, which `scope` names, in the
 * frame's `document`, the URL it loads); the
 * frame acknowledged the render of the page `scope` names drawn (`drawn`); the
 * Overview shows again (`close`).
 */
export type ActivationEvent =
  | { type: "open"; scope: string; document: string }
  | { type: "drawn"; scope: string }
  | { type: "close" };

/**
 * The identity of what the page view's frame draws: the page, the tenant it
 * is drawn for, and the state of the page it is drawn in. A render of the
 * same scope redraws the page in place, so it fades nothing; another scope
 * draws something else, which the frame shows once it acknowledged that
 * render.
 */
export function activationScope(
  page: string,
  tenant: string | undefined,
  state: string | undefined,
): string {
  return JSON.stringify([page, tenant ?? null, state ?? null]);
}

/**
 * The activation after `event`. Opening the scope already open leaves it as
 * it is. Opening another from the Overview, or while one renders, renders it;
 * opening another while a page is drawn or swapping swaps it in, so the page
 * on screen stays until the new one is drawn. Either way only the render of
 * the new scope draws the page. An acknowledgment of another scope than the
 * one rendering or swapping, or while nothing does, changes nothing.
 */
export function nextActivation(
  state: Activation,
  event: ActivationEvent,
): Activation {
  switch (event.type) {
    case "open":
      if (
        state.phase !== "idle" &&
        state.scope === event.scope &&
        state.document === event.document
      )
        return state;
      return {
        phase:
          state.phase !== "idle" &&
          state.phase !== "rendering" &&
          state.document === event.document
            ? "swapping"
            : "rendering",
        scope: event.scope,
        document: event.document,
      };
    case "drawn":
      return (state.phase === "rendering" || state.phase === "swapping") &&
        state.scope === event.scope
        ? { ...state, phase: "drawn" }
        : state;
    case "close":
      return { phase: "idle" };
  }
}

/**
 * The scope the module store is drawn under, as an activation and as a
 * render: it is no page, so no page's capture shows in its place, and every
 * render of it is the same, its tree being empty.
 */
export const STORE_SCOPE = JSON.stringify(["module-store"]);

/** What {@link renderAcknowledgments} tells an activation. */
export interface RenderAcknowledgments {
  /** A render of the scope `scope` was posted to the frame, for the activation `activation` names. */
  posted: (activation: string, scope: string) => void;
  /** The frame says it drew the render of the scope `scope`. */
  drawn: (scope: string) => void;
}

/**
 * Turns what the frame acknowledges, the scope of a render it drew, into the
 * activation that render belongs to, which `onDrawn` is told. Only the render
 * posted last counts: the acknowledgment of one the frame was handed before
 * it, which names another scope, tells nothing, so a page that was open
 * before never shows the frame of the page opened after it.
 */
export function renderAcknowledgments(
  onDrawn: (activation: string) => void,
): RenderAcknowledgments {
  let last: { activation: string; scope: string } | undefined;
  return {
    posted: (activation, scope) => {
      last = { activation, scope };
    },
    drawn: (scope) => {
      if (last?.scope === scope) onDrawn(last.activation);
    },
  };
}
