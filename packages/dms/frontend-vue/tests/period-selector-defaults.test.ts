// @vitest-environment jsdom
/**
 * What a PeriodSelector does when its author sets nothing: it offers a custom
 * range beside the default presets, and a selector that offers a comparison
 * starts compared with the previous period. An option the author sets keeps
 * its behaviour: explicit `presets` offer `custom` only when they list it, and
 * an explicit `defaultComparison` (`none` included) is the one it starts on.
 *
 * @packageDocumentation
 */
import { computed, createApp, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as inertiaRouter } from "@inertiajs/vue3";
import type { PeriodSelectorProps } from "@antelopejs/interface-dms/base/period-selector";
import PeriodSelector from "../layers/dms-ui/app/components/period/PeriodSelector.vue";

const NOW = new Date(2026, 9, 18, 13, 57);
const t = (key: string) => key;

let app: App | undefined;
let host: HTMLDivElement;

async function mountSelector(options: PeriodSelectorProps = {}) {
  app = createApp({
    render: () =>
      h(PeriodSelector, {
        componentId: "period",
        pageId: "sales",
        id: "sales",
        ...options,
      }),
  });
  app.config.globalProperties.$t = t;
  app.component("UIcon", () => h("i"));
  app.component("UPopover", (_, { slots }) => [
    slots.default?.(),
    slots.content?.(),
  ]);
  app.component("UDropdownMenu", (_props, { slots }) =>
    h("div", { "data-menu": "" }, slots.default?.()),
  );
  app.component("UButton", (_props, { attrs, slots }) =>
    h("button", { ...attrs, type: "button" }, [
      slots.leading?.(),
      slots.default?.(),
    ]),
  );
  app.component("UInputDate", () => h("input"));
  app.component("USelect", () => h("select"));
  app.mount(host);
  await nextTick();
}

const optionLabels = () =>
  [...host.querySelectorAll('[role="option"]')].map((option) =>
    option.textContent?.trim(),
  );
const offersCustomRange = () =>
  optionLabels().includes("dms.period.popover.custom_range");
const menuTrigger = () =>
  host.querySelector<HTMLButtonElement>("[data-menu] button");
const toggle = () =>
  host.querySelector<HTMLButtonElement>("button[aria-pressed]");
const rangeLabel = () =>
  host.querySelector(".dms-period-selector__range")?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(inertiaRouter, "replace").mockImplementation(() => {});
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref({ weekStart: 1 }) }));
  vi.stubGlobal("useI18n", () => ({ t, locale: ref("en-GB") }));
  vi.stubGlobal("useComponentEvent", () => ({}));
  vi.stubGlobal("useWatch", () => ({}));
  vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("usePreferences", () => ({
    getPreference: <T>(_key: string, fallback?: T) => fallback,
    setPreference: () => undefined,
  }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a selector given no presets", () => {
  it("offers a custom range beside the default presets", async () => {
    await mountSelector();
    expect(offersCustomRange()).toBe(true);
    expect(optionLabels().length).toBeGreaterThan(1);
  });

  it("offers no custom range when its presets leave `custom` out", async () => {
    await mountSelector({ presets: ["this-month", "last-month"] });
    expect(offersCustomRange()).toBe(false);
  });

  it("offers the custom range its presets list", async () => {
    await mountSelector({ presets: ["this-month", "custom"] });
    expect(offersCustomRange()).toBe(true);
  });
});

describe("a selector that offers comparisons", () => {
  it("starts compared with the previous period", async () => {
    await mountSelector();
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-period",
    );
  });

  it("starts on the first comparison it offers besides none", async () => {
    await mountSelector({
      comparisons: ["none", "previous-year", "previous-period"],
    });
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-year",
    );
  });

  it("starts on the comparison its author names", async () => {
    await mountSelector({ defaultComparison: "previous-year" });
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-year",
    );
  });

  it("starts on none when its author names none", async () => {
    await mountSelector({ defaultComparison: "none" });
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.none",
    );
  });

  it("starts switched on when a single comparison sits behind a toggle", async () => {
    await mountSelector({ comparisons: ["previous-period"] });
    expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
  });

  it("starts switched off behind a toggle when its author names none", async () => {
    await mountSelector({
      comparisons: ["previous-period"],
      defaultComparison: "none",
    });
    expect(toggle()?.getAttribute("aria-pressed")).toBe("false");
  });

  it("starts compared with a hidden control, whatever it offers", async () => {
    await mountSelector({ comparisonControl: "hidden" });
    expect(menuTrigger()).toBeNull();
    expect(toggle()).toBeNull();
    expect(rangeLabel()).toContain("dms.period.popover.vs");
  });
});

describe("a selector that offers no comparison besides none", () => {
  it("starts on none and draws no comparison", async () => {
    await mountSelector({ comparisons: ["none"] });
    expect(menuTrigger()).toBeNull();
    expect(toggle()).toBeNull();
    expect(rangeLabel()).not.toContain("dms.period.popover.vs");
  });
});
