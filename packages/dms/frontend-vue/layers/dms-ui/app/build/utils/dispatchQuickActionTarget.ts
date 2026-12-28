import {
  QUICK_ACTION_ADD,
  QUICK_ACTION_BUTTON,
  QUICK_ACTION_BUTTON_KEY,
  QUICK_ACTION_COMPONENT_KEY,
  QUICK_ACTION_QUERY_KEY,
} from "../../types/quick-actions";
import { notePressedButton } from "./quickActionTargets";

type QuickActionTargetHandler = (target: QuickActionTarget) => Promise<void>;

const targetHandlers: Record<
  QuickActionTarget["type"],
  QuickActionTargetHandler
> = {
  navigate: async (target) => {
    if (target.type !== "navigate") return;
    return navigateDms({ path: target.to, query: target.query });
  },

  openForm: async (target) => {
    if (target.type !== "openForm") return;
    return navigateDms({
      path: target.to,
      query: {
        [QUICK_ACTION_QUERY_KEY]: QUICK_ACTION_ADD,
        [QUICK_ACTION_COMPONENT_KEY]: target.component,
      },
    });
  },
  button: async (target) => {
    if (target.type !== "button") return;
    notePressedButton(target.component, target.button);
    return navigateDms({
      path: target.to,
      query: {
        [QUICK_ACTION_QUERY_KEY]: QUICK_ACTION_BUTTON,
        [QUICK_ACTION_COMPONENT_KEY]: target.component,
        [QUICK_ACTION_BUTTON_KEY]: target.button,
      },
    });
  },
  event: async (target) => {
    if (target.type !== "event") return;
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(target.name, { detail: target.payload }),
    );
  },
};

/**
 * Runs the client-side behavior a quick action declares through its
 * discriminated `target`: `navigate`, `openForm` and `button` route to the
 * action's page, `event` dispatches a window `CustomEvent` in place for whoever
 * listens. A navigation that fails is logged, not thrown.
 *
 * @returns Whether a handler took the target: false for a type none handles.
 */
export function dispatchQuickActionTarget(target: QuickActionTarget): boolean {
  const handler = targetHandlers[target.type];
  if (!handler) return false;
  handler(target).catch((error: unknown) => {
    console.error("[dms] Quick action target failed:", error);
  });
  return true;
}

/**
 * The quick action a key names among those served to the user: its
 * `category:id`, or its bare id when no other category uses it. Undefined for
 * one the user is not served, and for a bare id two categories share.
 */
export function findServedQuickAction(
  served: Record<string, QuickActionInfo> | undefined,
  key: string,
): QuickActionInfo | undefined {
  if (!served) return undefined;
  if (Object.hasOwn(served, key)) return served[key];
  const matches = Object.values(served).filter((entry) => entry.id === key);
  return matches.length === 1 ? matches[0] : undefined;
}
