// @vitest-environment jsdom
import UInput from "@nuxt/ui/components/Input.vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import DesignAdvanced from "../layers/dms-ui/app/entries/components/block-preview/design-system/DesignAdvanced";
import type { DesignChange } from "../layers/dms-ui/app/entries/utils/designSystemEdits";

const TOKEN = {
  name: "--ui-bg",
  path: "ui.bg",
  kind: "color" as const,
  light: "#ffffff",
  dark: "#000000",
  ownFiles: [],
  isDerived: false,
  description: undefined,
};

let unmount = (): void => undefined;

beforeEach(() => vi.stubGlobal("useI18n", () => ({ t: (key: string) => key })));

afterEach(() => {
  unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function typed(text: string) {
  const changes: DesignChange[] = [];
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(DesignAdvanced, {
        scheme: "light",
        disabled: false,
        isWriting: false,
        tokens: [TOKEN],
        onChange: (change) => changes.push(change),
      }),
  });
  app.component("UInput", UInput);
  app.component("UButton", () => null);
  app.component("UBadge", () => null);
  app.mount(host);
  unmount = () => app.unmount();
  await nextTick();
  const field = host.querySelector('input[aria-label="--ui-bg"]');
  if (!(field instanceof HTMLInputElement)) throw new Error("no field");
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();
  return { changes, shown: field.value };
}

it.each(["red", "", "12px", "#FFF"])(
  "puts the design's colour back after %j, which changes nothing (fails when the field keeps a text it did not write)",
  async (text) => {
    expect(await typed(text)).toEqual({ changes: [], shown: "#ffffff" });
  },
);

it.each(["#abc", "aabbcc", "#AABBCC"])(
  "writes %s, as the Simple level takes it (fails when only #rrggbb is a colour)",
  async (text) => {
    const { changes } = await typed(text);

    expect(changes).toMatchObject([
      { path: "ui.bg", value: { hex: "#aabbcc" } },
    ]);
  },
);
