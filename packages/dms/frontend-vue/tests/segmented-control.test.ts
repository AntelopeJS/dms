// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import SegmentedControl from "../layers/dms-ui/app/components/segmented/SegmentedControl.vue";
import { defined } from "./helpers/defined";
import { UButton } from "./helpers/mockup-ui-stubs";

let app: App | undefined;

const ITEMS = [
  { label: "English", value: "en" },
  { label: "Français", value: "fr" },
];

function mount(modelValue: string) {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(
          SegmentedControl,
          { items: ITEMS, modelValue },
          {
            leading: ({
              item,
              active,
            }: {
              item: (typeof ITEMS)[number];
              active: boolean;
            }) =>
              h("i", {
                "data-dot": item.value,
                "data-active": String(active),
              }),
          },
        ),
    }),
  );
  app.component("UButton", UButton);
  app.mount(host);
  return [...host.querySelectorAll<HTMLButtonElement>("button[role=radio]")];
}

beforeEach(() => {
  vi.stubGlobal("useDmsAppConfig", () => ({}));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("DmsSegmentedControl", () => {
  it("draws the leading slot of each segment before its label, given the segment and whether it is picked", () => {
    const segments = mount("fr");

    expect(
      segments.map((segment) => {
        const dot = defined(segment.querySelector("[data-dot]"));
        const label = segment.textContent?.trim() ?? "";
        return [
          dot.getAttribute("data-dot"),
          dot.getAttribute("data-active"),
          label,
          segment.innerHTML.indexOf("data-dot") <
            segment.innerHTML.indexOf(label),
        ];
      }),
    ).toEqual([
      ["en", "false", "English", true],
      ["fr", "true", "Français", true],
    ]);
  });
});
