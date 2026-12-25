// @vitest-environment jsdom
import { createApp, defineComponent, h, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StatGroup from "../layers/dms-ui/app/components/stat-group/StatGroup.vue";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";

const ITEM = { eyebrow: "Plan", value: "Business" };

let app: App | undefined;

function render(layout: "joined" | "cards", to?: string) {
  const root = document.createElement("div");
  app = createApp(StatGroup, {
    layout,
    label: "Workspace",
    items: [{ ...ITEM, to }],
  });
  provideExtraRuntime(app);
  registerTextBoundaries(app);
  app.component(
    "UTooltip",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("div", slots.default?.()),
    }),
  );
  app.mount(root);
  return root.querySelector("[aria-label='Workspace']");
}

beforeEach(async () => {
  await extraRuntime(vi.fn(async () => null));
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

describe.each(["joined", "cards"] as const)("a %s StatGroup", (layout) => {
  it("names a group, not a generic element whose name a screen reader drops", () => {
    expect(render(layout)?.getAttribute("role")).toBe("group");
  });

  it("names a navigation when a cell links", () => {
    const named = render(layout, "#plan");
    expect(named?.tagName).toBe("NAV");
    expect(named?.hasAttribute("role")).toBe(false);
  });
});
