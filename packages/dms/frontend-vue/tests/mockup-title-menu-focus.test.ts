// @vitest-environment jsdom
import UApp from "@nuxt/ui/components/App.vue";
import UButton from "@nuxt/ui/components/Button.vue";
import UDropdownMenu from "@nuxt/ui/components/DropdownMenu.vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref } from "vue";
import MockupTitle from "../layers/dms-ui/app/build/components/block-preview/MockupTitle.vue";
import { defined } from "./helpers/defined";
import { stubObservers } from "./helpers/fake-observers";
import { stubMenuRuntime } from "./helpers/mockup-sidebar";

let unmount = (): void => undefined;

beforeEach(() => {
  stubMenuRuntime();
  stubObservers();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
  }));
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function key(target: Element | null, name: string): Promise<void> {
  target?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
}

it("gives the focus back to the title's button when Escape closes its menu (fails when every close keeps the focus off the button, as Rename needs)", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp({
    render: () => h(UApp, null, () => h(MockupTitle, { title: "Order desk" })),
  });
  app.component("UButton", UButton);
  app.component("UDropdownMenu", UDropdownMenu);
  app.component("UIcon", () => null);
  app.mount(host);
  unmount = () => app.unmount();
  await nextTick();
  const button = defined(
    host.querySelector<HTMLElement>("[data-dms-mockup-title-menu]"),
  );

  button.focus();
  await key(button, "Enter");
  expect(document.querySelector("[role=menu]")).not.toBeNull();
  await key(document.activeElement, "Escape");

  expect(document.querySelector("[role=menu]")).toBeNull();
  expect(document.activeElement).toBe(button);
});
