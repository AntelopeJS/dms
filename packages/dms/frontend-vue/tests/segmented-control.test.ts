// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import SegmentedControl from "../layers/dms-ui/app/components/segmented/SegmentedControl.vue";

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
        const dot = segment.firstElementChild;
        return [
          dot?.getAttribute("data-dot"),
          dot?.getAttribute("data-active"),
          segment.textContent?.trim(),
        ];
      }),
    ).toEqual([
      ["en", "false", "English"],
      ["fr", "true", "Français"],
    ]);
  });
});
