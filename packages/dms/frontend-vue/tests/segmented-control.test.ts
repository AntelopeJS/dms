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

function mount(
  modelValue: string,
  handlers: Record<string, (value: string) => void> = {},
  items: ((typeof ITEMS)[number] & { disabled?: boolean })[] = ITEMS,
) {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(
          SegmentedControl,
          { items, modelValue, ...handlers },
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

  it("puts the tab stop on the first enabled segment when the selected one is disabled, and on the selected one else (fails when Tab cannot reach the control)", () => {
    const tabStops = (items: { disabled?: boolean }[]) => {
      const segments = mount(
        "fr",
        {},
        ITEMS.map((item, index) => ({ ...item, ...items[index] })),
      );
      const stops = segments
        .filter((segment) => segment.tabIndex === 0 && !segment.disabled)
        .map((segment) => segment.textContent?.trim());
      app?.unmount();
      return stops;
    };

    expect(tabStops([{}, { disabled: true }])).toEqual(["English"]);
    expect(tabStops([{}, {}])).toEqual(["Français"]);
  });

  it("emits reselect with the value of the segment picked while it is already selected, and leaves the model alone (fails when the pick of the selected segment is swallowed, or it also updates the model)", () => {
    const reselected: string[] = [];
    const updated: string[] = [];
    const [english, french] = mount("fr", {
      onReselect: (value) => reselected.push(value),
      "onUpdate:modelValue": (value) => updated.push(value),
    });

    french?.click();

    expect(reselected).toEqual(["fr"]);
    expect(updated).toEqual([]);
    english?.click();
    expect(reselected).toEqual(["fr"]);
    expect(updated).toEqual(["en"]);
  });
});
