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
import { tunerTarget } from "../layers/dms-ui/app/entries/utils/designTuner";
import { defined } from "./helpers/defined";
import { UButton, UIcon } from "./helpers/mockup-ui-stubs";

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

function fakeTuning(
  atom: "sidebar" | "nav",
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
  atom: "sidebar" | "nav",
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
});
