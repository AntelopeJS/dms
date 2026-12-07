import { computed, inject, type ComputedRef } from "vue";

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
