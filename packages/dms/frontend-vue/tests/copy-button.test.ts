// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CopyButton from "../layers/dms-ui/app/components/copy/CopyButton.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;
const copied: string[] = [];

beforeEach(() => {
  copied.length = 0;
  vi.stubGlobal("useI18n", () => ({ t: String }));
  document.execCommand = (command) => {
    const { activeElement } = document;
    const field =
      activeElement instanceof HTMLTextAreaElement
        ? activeElement
        : document.querySelector("textarea");
    if (command === "copy" && field) copied.push(field.value);
    return true;
  };
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it("copies and says so on a page served over plain http, where the browser has no clipboard API", async () => {
  const host = document.createElement("div");
  app = createApp({ render: () => h(CopyButton, { value: "dms_123" }) });
  app.component(
    "UButton",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("button", slots.default?.()),
    }),
  );
  app.component("UIcon", { render: () => h("i") });
  app.mount(host);
  const button = defined(host.querySelector("button"));
  button.click();
  await nextTick();
  await nextTick();
  expect(copied).toEqual(["dms_123"]);
  expect(button.title).toBe("dms.button.copied");
});
