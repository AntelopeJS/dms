// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, reactive } from "vue";
import { expect, it, vi } from "vitest";
import {
  ASSISTANT_ACTIONS_KEY,
  useAssistantActions,
  type AssistantActions,
} from "../layers/dms-ui/app/entries/composables/block-preview/useAssistantActions";

/** What `useAssistantActions` answers in a component, with `provided` under the key dms-assistant uses. */
function read(provided?: AssistantActions) {
  let answer: ReturnType<typeof useAssistantActions> | undefined;
  const app = createApp(
    defineComponent({
      setup() {
        answer = useAssistantActions();
        return () => h("div");
      },
    }),
  );
  if (provided !== undefined) app.provide(ASSISTANT_ACTIONS_KEY, provided);
  app.mount(document.createElement("div"));
  if (!answer) throw new Error("the composable did not run");
  return { assistant: answer, unmount: () => app.unmount() };
}

it("uses the key dms-assistant provides its actions under (fails on a key of another name, which no assistant provides)", () => {
  expect(ASSISTANT_ACTIONS_KEY).toBe(
    Symbol.for("dms-assistant:assistant-actions"),
  );
});

it("answers null when the module is absent, and does not warn about the missing injection (fails on an object for a project without dms-assistant, or a warning from a default left out)", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

  const { assistant, unmount } = read();

  expect(assistant.value).toBeNull();
  expect(warn).not.toHaveBeenCalled();
  unmount();
  warn.mockRestore();
});

it("answers null when the assistant is provided but not available (fails on a form offered to an assistant that does not run in this tab)", () => {
  const { assistant, unmount } = read({
    isAvailable: false,
    startConversation: vi.fn(),
  });

  expect(assistant.value).toBeNull();
  unmount();
});

it("answers the actions themselves when the assistant is available, and follows it as it starts or stops (fails on a snapshot taken at setup, a copy of the actions, or an answer that stays null)", async () => {
  const startConversation = vi.fn();
  const provided = reactive({ isAvailable: false, startConversation });
  const { assistant, unmount } = read(provided);
  expect(assistant.value).toBeNull();

  provided.isAvailable = true;
  await nextTick();
  const actions: AssistantActions | null = assistant.value;
  actions?.startConversation("prompt", { send: true });

  expect(actions).toBe(provided);
  expect(startConversation).toHaveBeenCalledExactlyOnceWith("prompt", {
    send: true,
  });
  provided.isAvailable = false;
  await nextTick();
  expect(assistant.value).toBeNull();
  unmount();
});
