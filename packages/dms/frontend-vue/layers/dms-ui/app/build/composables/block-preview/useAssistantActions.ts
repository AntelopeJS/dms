import { computed, inject, type Component, type ComputedRef } from "vue";

/**
 * The assistant as the Mockups UI uses it: dms-assistant's public actions,
 * described here without importing it. `startConversation` opens the panel on
 * a new conversation with `prompt`; with `send`, it sends it as the first
 * message.
 */
export interface AssistantActions {
  /** The assistant runs in this tab. Reactive. */
  readonly isAvailable: boolean;
  startConversation(
    prompt: string,
    options?: { mode?: "plan" | "normal"; send?: boolean },
  ): void;
}

/**
 * The key dms-assistant provides {@link AssistantActions} under, with a `null`
 * default when the module is absent. `Symbol.for` resolves to the same symbol
 * in every layer.
 */
export const ASSISTANT_ACTIONS_KEY = Symbol.for(
  "dms-assistant:assistant-actions",
);

/**
 * The DMS assistant when this tab has one, `null` when it has none: the
 * module is absent, or it is present and its `isAvailable` is false. Every
 * "is there an assistant" decision of the Mockups UI reads this composable
 * and nothing else, so a further reason for having none, such as a project
 * that turns the analyst off, is added here. Reactive: the value changes
 * when the assistant starts in the tab.
 */
export function useAssistantActions(): ComputedRef<AssistantActions | null> {
  const actions = inject<AssistantActions | null>(ASSISTANT_ACTIONS_KEY, null);
  return computed(() => (actions?.isAvailable ? actions : null));
}

/**
 * The key dms-assistant provides its "connect the assistant" block under: a Vue
 * component, `provide`d on the app with this key, that the New mockup page
 * draws with no props in a slot at the top of its form. The page does not
 * import dms-assistant, and `Symbol.for` resolves to the same symbol in every
 * layer:
 *
 * ```ts
 * nuxtApp.vueApp.provide(Symbol.for("dms-assistant:sign-in-block"), SignInBlock);
 * ```
 *
 * The contract the component keeps:
 *
 * - It renders its block only while no working sign-in is detected, and
 *   nothing otherwise.
 * - While it has no working sign-in, the assistant's `isAvailable` stays
 *   false, so the page works without the assistant: it hides the database
 *   section and hands the request to the developer's own agent.
 * - Once sign-in works, `isAvailable` turns true. The page reads it
 *   reactively, so it shows the database section and hands the request to the
 *   assistant with no reload.
 */
export const ASSISTANT_SIGN_IN_KEY = Symbol.for("dms-assistant:sign-in-block");

/**
 * The component dms-assistant provides under {@link ASSISTANT_SIGN_IN_KEY}, or
 * `null` when the module is absent.
 */
export function useAssistantSignIn(): Component | null {
  return inject<Component | null>(ASSISTANT_SIGN_IN_KEY, null);
}
