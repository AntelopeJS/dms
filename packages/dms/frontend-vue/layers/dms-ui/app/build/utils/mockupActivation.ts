/** How long the page view's frame takes to fade in over the image of the page it draws, in milliseconds. */
export const ACTIVATION_FADE_MS = 150;

/**
 * What the page view shows of the page being opened. The frame is `idle`
 * while the Overview shows, and `rendering` from the moment a page is opened
 * until the frame reported that page laid out, during which the page's
 * capture, when it has one, shows in the frame's place and the frame itself
 * is not seen, so the page it drew before never is. It is `drawn` from then.
 */
export type Activation =
  | { phase: "idle" }
  | { phase: "rendering"; scope: string }
  | { phase: "drawn"; scope: string };

/**
 * What moves the page view from one {@link Activation} to the next: a page is
 * opened, or what the frame draws changed (`open`, which `scope` names); the
 * frame reported the page it was handed laid out (`laid-out`); the Overview
 * shows again (`close`).
 */
export type ActivationEvent =
  { type: "open"; scope: string } | { type: "laid-out" } | { type: "close" };

/**
 * The identity of what the page view's frame draws: the page, the tenant it
 * is drawn for and whether it reads real data. A render of the same scope
 * redraws the page in place, so it fades nothing; another scope draws
 * something else, so the frame is hidden until it reported it laid out.
 */
export function activationScope(
  page: string,
  tenant: string | undefined,
  realData: boolean,
): string {
  return JSON.stringify([page, tenant ?? null, realData]);
}

/**
 * The activation after `event`. Opening the scope already open leaves it as
 * it is, and opening another while one renders replaces it, so the layout
 * the frame reports next is the new scope's. A layout reported while nothing
 * renders changes nothing.
 */
export function nextActivation(
  state: Activation,
  event: ActivationEvent,
): Activation {
  switch (event.type) {
    case "open":
      return state.phase !== "idle" && state.scope === event.scope
        ? state
        : { phase: "rendering", scope: event.scope };
    case "laid-out":
      return state.phase === "rendering"
        ? { phase: "drawn", scope: state.scope }
        : state;
    case "close":
      return { phase: "idle" };
  }
}
