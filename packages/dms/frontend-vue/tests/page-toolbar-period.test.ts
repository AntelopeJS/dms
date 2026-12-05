// @vitest-environment jsdom
/**
 * The PeriodSelector of a `pageToolbar()`, mounted from the options the
 * interface gives it: every segment named in full whatever it shows (a short
 * code in the reader's language, the custom preset's calendar icon alone),
 * and the comparison menu
 * drawn as soon as the period offers more than one choice, as tall as the
 * other controls, naming the compared window that the range label then leaves
 * out.
 *
 * @packageDocumentation
 */
import { computed, createApp, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as inertiaRouter } from "@inertiajs/vue3";
import {
  pageToolbar,
  type PageToolbarOptions,
} from "@antelopejs/interface-dms/base/page-toolbar";
import {
  DEFAULT_PERIOD_SCOPE,
  PeriodSelectorSchema,
  type PeriodSelectorProps,
} from "@antelopejs/interface-dms/base/period-selector";
import PageToolbarBlock from "../layers/dms-ui/app/components/blocks/PageToolbarBlock.vue";
import PeriodSelector from "../layers/dms-ui/app/components/period/PeriodSelector.vue";
import DmsSegmentedControl from "../layers/dms-ui/app/components/segmented/SegmentedControl.vue";
import coreEnGB from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import coreFrFR from "../layers/dms-core/app/entries/i18n/locales/core-fr-FR.json";

let app: App | undefined;
let host: HTMLDivElement;

type ShortPresets = Record<string, string>;

/** The locale's short codes, keyed as `t` reads them; any other key echoes. */
function shortPresetMessages(codes: ShortPresets): Map<string, string> {
  return new Map<string, string>(
    Object.entries(codes).map(([preset, code]) => [
      `dms.period.short_presets.${preset}`,
      code,
    ]),
  );
}

let messages = new Map<string, string>();
const t = (key: string) => messages.get(key) ?? key;

/** The period child's options, as `pageToolbar()` serializes them. */
function toolbarPeriod(
  period: PageToolbarOptions["period"],
): PeriodSelectorProps {
  const serialized = pageToolbar({ live: false, period }).serializeSync();
  const child = serialized.children?.find((entry) => entry.id === "period");
  if (!child) throw new Error("the toolbar serializes no period child");
  return PeriodSelectorSchema.parse(child.component.options);
}

async function mountPeriod(period: PageToolbarOptions["period"]) {
  const options = toolbarPeriod(period);
  app = createApp({
    render: () =>
      h(PageToolbarBlock, { componentId: "toolbar", pageId: "sales" }, () => [
        h(PeriodSelector, {
          componentId: "toolbar.period",
          pageId: "sales",
          ...options,
          id: options.id ?? DEFAULT_PERIOD_SCOPE,
        }),
      ]),
  });
  app.config.globalProperties.$t = t;
  app.component("UIcon", () => h("i"));
  app.component("DmsSegmentedControl", DmsSegmentedControl);
  app.component("UPopover", (_, { slots }) => [
    slots.default?.(),
    slots.anchor?.(),
  ]);
  app.component("UDropdownMenu", (props: { items?: unknown[][] }, { slots }) =>
    h(
      "div",
      { "data-menu": (props.items?.[0] ?? []).length },
      slots.default?.(),
    ),
  );
  app.component("UButton", (props: { size?: string }, { attrs, slots }) =>
    h("button", { ...attrs, type: "button", "data-size": props.size }, [
      slots.leading?.(),
      slots.default?.(),
    ]),
  );
  app.mount(host);
  await nextTick();
  return options;
}

const segments = () => [
  ...host.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
];
const comparisonMenu = () => host.querySelector("[data-menu]");
const menuTrigger = () => comparisonMenu()?.querySelector("button");
const rangeLabel = () =>
  host.querySelector(".dms-period-selector__range")?.textContent?.trim();

const NOW = new Date(2026, 9, 18, 13, 57);

beforeEach(() => {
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
  messages = shortPresetMessages(coreEnGB.dms.period.short_presets);
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("its segments", () => {
  it("name every preset in full, a short code or an icon alone", async () => {
    await mountPeriod({
      id: "sales",
      presets: ["last-24h", "last-7-days", "custom"],
    });
    expect(segments().map((segment) => segment.textContent?.trim())).toEqual([
      "24H",
      "7D",
      "",
    ]);
    expect(
      segments().map((segment) => segment.getAttribute("aria-label")),
    ).toEqual([
      "dms.period.presets.last-24h",
      "dms.period.presets.last-7-days",
      "dms.period.presets.custom",
    ]);
  });

  it("write their short codes in the reader's language", async () => {
    messages = shortPresetMessages(coreFrFR.dms.period.short_presets);
    await mountPeriod({
      id: "sales",
      presets: ["last-24h", "last-7-days", "ytd", "all"],
    });
    expect(segments().map((segment) => segment.textContent?.trim())).toEqual([
      "24 h",
      "7 j",
      "Année",
      "Tout",
    ]);
  });
});

describe("its comparison", () => {
  it("is a menu when the period offers more than one choice", async () => {
    const options = await mountPeriod({
      id: "sales",
      comparisons: ["previous-period", "previous-year", "none"],
    });
    expect(options.comparisonControl).toBe("menu");
    expect(options.defaultComparison).toBeUndefined();
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-period",
    );
    expect(comparisonMenu()?.getAttribute("data-menu")).toBe("3");
    const trigger = comparisonMenu()?.querySelector("button");
    expect(trigger?.className).toContain("h-7");
    expect(trigger?.getAttribute("data-size")).toBe("sm");
  });

  it("keeps the page's own choice of comparison", async () => {
    const options = await mountPeriod({
      id: "sales",
      comparisons: ["none", "previous-period", "previous-year"],
      defaultComparison: "previous-year",
    });
    expect(options).toMatchObject({
      comparisonControl: "menu",
      defaultComparison: "previous-year",
    });
  });

  it("is hidden for a single comparison, which stays on", async () => {
    const options = await mountPeriod({
      id: "sales",
      comparisons: ["previous-period"],
    });
    expect(options.comparisonControl).toBe("hidden");
    expect(comparisonMenu()).toBeNull();
    expect(host.textContent).toContain("dms.period.popover.vs");
  });
});

describe("its comparison menu", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the window of the previous period, its days alone", async () => {
    await mountPeriod({
      id: "sales",
      comparisons: ["previous-period", "previous-year", "none"],
    });
    expect(menuTrigger()?.textContent?.trim()).toBe(
      "dms.period.popover.vs 16 – 17 Oct",
    );
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-period",
    );
    expect(menuTrigger()?.getAttribute("aria-label")).toBe(
      "dms.period.comparison_aria: dms.period.comparisons.previous-period, 16 – 17 Oct",
    );
  });

  it("names the window of the previous year, with its year", async () => {
    await mountPeriod({
      id: "sales",
      comparisons: ["previous-period", "previous-year", "none"],
      defaultComparison: "previous-year",
    });
    expect(menuTrigger()?.textContent?.trim()).toBe(
      "dms.period.popover.vs 17 – 18 Oct 2025",
    );
    expect(menuTrigger()?.getAttribute("title")).toBe(
      "dms.period.comparisons.previous-year",
    );
  });

  it("reads the no-comparison option when nothing is compared", async () => {
    await mountPeriod({
      id: "sales",
      comparisons: ["previous-period", "previous-year", "none"],
      defaultComparison: "none",
    });
    expect(menuTrigger()?.textContent?.trim()).toBe(
      "dms.period.comparisons.none",
    );
    expect(menuTrigger()?.getAttribute("aria-label")).toBe(
      "dms.period.comparison_aria: dms.period.comparisons.none",
    );
  });

  it("leaves the compared window out of the range label", async () => {
    await mountPeriod({
      id: "sales",
      comparisons: ["previous-period", "previous-year", "none"],
    });
    expect(rangeLabel()).toBe("dms.period.since");
  });

  it("is not there to take it for a single comparison", async () => {
    await mountPeriod({ id: "sales", comparisons: ["previous-period"] });
    expect(rangeLabel()).toMatch(
      /^dms\.period\.since\s+·\s+dms\.period\.popover\.vs\s+16 Oct, \d{2}:\d{2} – 17 Oct, \d{2}:\d{2}$/,
    );
  });
});
