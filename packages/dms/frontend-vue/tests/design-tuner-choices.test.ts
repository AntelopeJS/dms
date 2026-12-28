// @vitest-environment jsdom
import { type ChoiceKey, SETTING_CHOICES } from "@antelopejs/dms-design";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  type FunctionalComponent,
  h,
  computed,
  nextTick,
  type App,
} from "vue";
import TunerChoices from "../layers/dms-ui/app/entries/components/block-preview/design-system/tuner/TunerChoices";
import type {
  ComponentsDesign,
  TunerWriter,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsDesign";
import {
  ATOM_CATALOG,
  type AtomName,
} from "../layers/dms-ui/app/entries/utils/designComponents";
import {
  designRungs,
  tunerTarget,
} from "../layers/dms-ui/app/entries/utils/designTuner";
import { defined } from "./helpers/defined";
import { pressKey, tabStops } from "./helpers/radio-groups";
import { UButton, UIcon } from "./helpers/mockup-ui-stubs";

const CHART_KEYS = [
  "barRadius",
  "legendMarker",
  "grid",
  "seriesFill",
  "donutThickness",
  "lineWidth",
  "labelFont",
] as const satisfies readonly ChoiceKey[];

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

type ChoiceAtom = "sidebar" | "nav" | "iconWell" | "surface" | "chart";

function fakeTuning(
  atom: ChoiceAtom,
  settings: Partial<Record<ChoiceKey, string>>,
): Pick<ComponentsDesign, "settings" | "catalog"> {
  return {
    settings: computed(() => ({ [atom]: { "*": settings } })),
    catalog: (name: AtomName) => ATOM_CATALOG[name],
  };
}

const Passthrough: FunctionalComponent = (_props, { slots }) =>
  h("span", slots.default?.());

async function mount(
  atom: ChoiceAtom,
  settings: Partial<Record<ChoiceKey, string>> = {},
) {
  const picked: Parameters<TunerWriter["pick"]>[0][] = [];
  const writer: TunerWriter = {
    begin: () => undefined,
    end: () => undefined,
    set: () => undefined,
    pick: (setting) => picked.push(setting),
  };
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(TunerChoices, {
        tuning: fakeTuning(atom, settings),
        target: tunerTarget(atom, "default", {}),
        writer,
      }),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.component("UTooltip", Passthrough);
  app.mount(host);
  await nextTick();
  return picked;
}

const radios = () => [
  ...host.querySelectorAll<HTMLElement>("[data-dms-tuner-choice-value]"),
];
const checked = () =>
  radios().map((radio) => radio.getAttribute("aria-checked"));

describe("the Tuner's choices", () => {
  it("offers the sidebar's layout as a radio group of its two values, the first checked until one is set (fails when the default is not the first value or a value is missing)", async () => {
    await mount("sidebar");

    expect(radios().map((radio) => radio.dataset.dmsTunerChoiceValue)).toEqual([
      ...SETTING_CHOICES.layout,
    ]);
    expect(checked()).toEqual(["true", "false"]);
    expect(host.querySelector("[data-dms-tuner-changed]")).toBeNull();
  });

  it("writes a picked value to the whole atom under its own key (fails when the nav's style is written under the layout key, or at a role scope)", async () => {
    const picked = await mount("nav");

    defined(
      radios().find((radio) => radio.dataset.dmsTunerChoiceValue === "solid"),
    ).click();

    expect(picked).toEqual([
      { atom: "nav", scope: "*", key: "active", value: "solid" },
    ]);
  });

  it("marks a set choice as changed and gives it back with a null value (fails when the mark is missing or the reset writes the default's name)", async () => {
    const picked = await mount("sidebar", { layout: "floating" });

    expect(checked()).toEqual(["false", "true"]);
    defined(
      host.querySelector<HTMLElement>("[data-dms-tuner-changed]"),
    ).click();

    expect(picked).toEqual([
      { atom: "sidebar", scope: "*", key: "layout", value: null },
    ]);
  });

  it("offers the chart's seven choices in the order of the atom, each with every value of the design system (fails when a chart choice is missing, reordered or short of a value)", async () => {
    await mount("chart");

    const groups = [
      ...host.querySelectorAll<HTMLElement>("[data-dms-tuner-choice]"),
    ];
    expect(groups.map((group) => group.dataset.dmsTunerChoiceKey)).toEqual(
      CHART_KEYS,
    );
    for (const key of CHART_KEYS) {
      const values = [
        ...host.querySelectorAll<HTMLElement>(
          `[data-dms-tuner-choice-key="${key}"] [data-dms-tuner-choice-value]`,
        ),
      ];
      expect(values.map((radio) => radio.dataset.dmsTunerChoiceValue)).toEqual([
        ...SETTING_CHOICES[key],
      ]);
      expect(values[0]?.getAttribute("aria-checked")).toBe("true");
    }
  });

  it("writes a chart choice to the whole atom under its own key (fails when the donut thickness lands under the line width's key or at a role scope)", async () => {
    const picked = await mount("chart");

    defined(
      host.querySelector<HTMLElement>(
        '[data-dms-tuner-choice-key="donutThickness"] [data-dms-tuner-choice-value="thin"]',
      ),
    ).click();

    expect(picked).toEqual([
      { atom: "chart", scope: "*", key: "donutThickness", value: "thin" },
    ]);
  });

  it("marks only the chart choice that is set and checks its value (fails when a set grid marks the bar radius too)", async () => {
    await mount("chart", { grid: "dashed" });

    const changed = [
      ...host.querySelectorAll<HTMLElement>("[data-dms-tuner-changed]"),
    ];
    expect(changed).toHaveLength(1);
    expect(
      defined(
        host.querySelector(
          '[data-dms-tuner-choice-key="grid"] [aria-checked="true"]',
        ),
      ).getAttribute("data-dms-tuner-choice-value"),
    ).toBe("dashed");
  });
});

describe("the Tuner's choices of the icon well and the surface", () => {
  const groups = () =>
    [...host.querySelectorAll<HTMLElement>("[data-dms-tuner-choice]")].map(
      (group) => ({
        key: group.dataset.dmsTunerChoiceKey,
        values: [
          ...group.querySelectorAll<HTMLElement>(
            "[data-dms-tuner-choice-value]",
          ),
        ].map((radio) => radio.dataset.dmsTunerChoiceValue),
      }),
    );

  it("offers the icon well's corners and the surface's border, two shadows, translucency and blur, one radio group each, with every value the closed list names in its order (fails when a value or a group is missing, or the shadows share one group)", async () => {
    await mount("iconWell");
    expect(groups()).toEqual([
      { key: "corners", values: [...SETTING_CHOICES.corners] },
    ]);
    app?.unmount();
    host.remove();

    await mount("surface");
    expect(groups()).toEqual([
      { key: "border", values: [...SETTING_CHOICES.border] },
      { key: "cardShadow", values: [...SETTING_CHOICES.cardShadow] },
      { key: "controlShadow", values: [...SETTING_CHOICES.controlShadow] },
      { key: "translucency", values: [...SETTING_CHOICES.translucency] },
      { key: "blur", values: [...SETTING_CHOICES.blur] },
    ]);
    expect(checked().filter((state) => state === "true")).toHaveLength(5);
  });

  it("writes a picked shadow to the whole atom under its own key, the card's apart from the controls' (fails when the card's shadow is written under the control's key)", async () => {
    const picked = await mount("surface");

    const hard = [
      ...host.querySelectorAll<HTMLElement>(
        '[data-dms-tuner-choice-key="cardShadow"] [data-dms-tuner-choice-value="hard"]',
      ),
    ];
    expect(hard).toHaveLength(1);
    defined(hard[0]).click();

    expect(picked).toEqual([
      { atom: "surface", scope: "*", key: "cardShadow", value: "hard" },
    ]);
  });

  it("marks the one choice that is set and checks its value (fails when the mark lands on every choice of the atom)", async () => {
    await mount("surface", { border: "thick" });

    expect(host.querySelectorAll("[data-dms-tuner-changed]")).toHaveLength(1);
    expect(
      defined(
        host.querySelector(
          '[data-dms-tuner-choice-key="border"] [aria-checked="true"]',
        ),
      ).getAttribute("data-dms-tuner-choice-value"),
    ).toBe("thick");
  });

  it("catalogs both atoms as tuned as a whole, with their choices and no stepped setting (fails when an atom takes a radius step, or the Tuner names a rung for its role or variant, which a choice has no reach to)", () => {
    expect(Object.keys(ATOM_CATALOG.iconWell.settings)).toEqual(["corners"]);
    expect(Object.keys(ATOM_CATALOG.surface.settings)).toEqual([
      "border",
      "cardShadow",
      "controlShadow",
      "translucency",
      "blur",
    ]);
    for (const atom of ["iconWell", "surface"] as const) {
      const [rung, ...others] = designRungs({
        target: tunerTarget(atom, "default", {}),
        usages: [],
        settings: {},
        t: (key) => key,
        te: () => true,
      });
      expect(others).toEqual([]);
      expect(rung?.label).toBe(`dms.mockup.design_system.tuner.every_${atom}`);
    }
  });
});

it("moves a choice with an arrow, one tab stop to its group (fails when each value is a tab stop and an arrow does nothing)", async () => {
  const picked = await mount("sidebar", { layout: "floating" });
  const [first, second] = radios().map(defined);
  expect(tabStops(host)).toEqual([second]);

  pressKey(defined(second), "ArrowLeft");

  expect(document.activeElement).toBe(first);
  expect(picked).toEqual([
    {
      atom: "sidebar",
      scope: "*",
      key: "layout",
      value: SETTING_CHOICES.layout[0],
    },
  ]);
});
