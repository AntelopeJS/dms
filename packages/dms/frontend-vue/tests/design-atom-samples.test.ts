// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import AtomVariants from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/AtomVariants";
import DesignAtomSample from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/DesignAtomSample";
import {
  REGISTRY_FAMILIES,
  type RegistryFamily,
  type RegistryVariant,
} from "../layers/dms-ui/app/entries/utils/designRegistry";
import { tunerTarget } from "../layers/dms-ui/app/entries/utils/designTuner";
import { defined } from "./helpers/defined";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const family = (id: RegistryFamily["id"]): RegistryFamily =>
  defined(REGISTRY_FAMILIES.find((entry) => entry.id === id));

const UBadge: FunctionalComponent = (_props, { attrs }) => h("span", attrs);
const DmsStatusPill: FunctionalComponent = (_props, { attrs }) =>
  h("span", { "data-status": "", ...attrs });

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key, te: () => true }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

async function mount(render: () => ReturnType<typeof h>): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.component("UButton", UButton);
  app.component("UBadge", UBadge);
  app.component("UIcon", UIcon);
  app.component("DmsStatusPill", DmsStatusPill);
  app.mount(host);
  await nextTick();
}

const sample = (atom: RegistryVariant["atom"], variant: string) =>
  h(DesignAtomSample, { sample: { atom, variant } });

describe("the atom cards' variants", () => {
  it("list the subtle and link buttons, an icon-only row and a size row, and the size row spans the states (fails when a variant the card draws is missing)", () => {
    const keys = family("buttons").variants.map((entry) => entry.variant);

    expect(keys).toEqual(
      expect.arrayContaining([
        "primary-subtle",
        "neutral-link",
        "primary-default-icon",
        "primary-default-sizes",
      ]),
    );
    expect(family("buttons").spanning).toEqual([
      "button:primary-default-sizes",
    ]);
  });

  it("list the soft and subtle badges and an icon row, and the info, live, outline and text statuses (fails when a badge or a status variant is missing)", () => {
    expect(family("badges").variants.map((entry) => entry.variant)).toEqual(
      expect.arrayContaining([
        "primary-soft",
        "neutral-subtle",
        "primary-default-icon",
      ]),
    );
    expect(family("statuses").variants.map((entry) => entry.variant)).toEqual(
      expect.arrayContaining([
        "info",
        "success-live",
        "warning-outline",
        "neutral-text",
      ]),
    );
  });

  it("keep the ids the mockup counts for a button, a badge and a status (fails when a counted id is renamed)", () => {
    const has = (id: RegistryFamily["id"], variant: string) =>
      family(id).variants.some((entry) => entry.variant === variant);

    expect(has("buttons", "neutral-ghost")).toBe(true);
    expect(has("badges", "success-solid")).toBe(true);
    expect(has("statuses", "success")).toBe(true);
  });

  it("tune a status on its tone, however its look is named (fails when a live-dot status is tuned as a role of its own)", () => {
    expect(tunerTarget("status", "success-live", {}).role).toBe("success");
    expect(tunerTarget("status", "success", {}).role).toBe("success");
  });
});

describe("an atom sample", () => {
  it("draws the link button as a link, not the default fill (fails when the link fill is not one the sample knows)", async () => {
    await mount(() => sample("button", "neutral-link"));

    expect(host.querySelector("button")?.getAttribute("variant")).toBe("link");
  });

  it("draws the icon-only button with no label and a name for the screen reader (fails when the icon row draws a labelled button)", async () => {
    await mount(() => sample("button", "primary-default-icon"));

    const button = defined(host.querySelector("button"));
    expect(button.hasAttribute("label")).toBe(false);
    expect(button.getAttribute("aria-label")).toBe(
      "dms.mockup.design_system.sample_button_neutral",
    );
  });

  it("draws the size row as one button per size, in order (fails when it draws a single size)", async () => {
    await mount(() => sample("button", "primary-default-sizes"));

    expect(
      [...host.querySelectorAll("button")].map((button) =>
        button.getAttribute("size"),
      ),
    ).toEqual(["xs", "sm", "md", "lg", "xl"]);
  });

  it("draws the badge icon row with an icon and the others without (fails when every badge has an icon, or none)", async () => {
    await mount(() =>
      h("div", [
        sample("badge", "primary-default-icon"),
        sample("badge", "primary-soft"),
      ]),
    );

    const [withIcon, without] = [...host.querySelectorAll("span")];
    expect(withIcon?.getAttribute("icon")).toBeTruthy();
    expect(without?.hasAttribute("icon")).toBe(false);
  });

  it.each([
    ["info", "info", "static", null],
    ["success-live", "success", "live", null],
    ["warning-outline", "warning", "static", "outline"],
    ["neutral-text", "neutral", "static", "text"],
  ])(
    "draws the %s status as tone %s with a %s dot and look %s (fails when the tone is read from the whole id, or the look is dropped)",
    async (variant, tone, dot, look) => {
      await mount(() => sample("status", variant));

      const pill = defined(host.querySelector("[data-status]"));
      expect(pill.getAttribute("tone")).toBe(tone);
      expect(pill.getAttribute("dot")).toBe(dot);
      expect(pill.getAttribute("variant")).toBe(look);
    },
  );
});

describe("a row that spans the states", () => {
  it("draws its sample once, across every state column, and selects at rest (fails when the size row repeats once per state)", async () => {
    const picks: string[] = [];
    await mount(() =>
      h(AtomVariants, {
        family: family("buttons"),
        selected: undefined,
        focused: undefined,
        onPick: (variant: RegistryVariant, state: string) =>
          picks.push(`${variant.variant}:${state}`),
      }),
    );

    const row = defined(
      host.querySelector(
        "[data-dms-workshop-row='button:primary-default-sizes']",
      ),
    );
    const cells = row.querySelectorAll("[data-dms-workshop-sample]");
    expect(cells).toHaveLength(1);
    expect(cells[0]?.classList.contains("col-end-[-1]")).toBe(true);
    defined(
      row.querySelector<HTMLElement>("[data-dms-workshop-sample]"),
    ).click();
    expect(picks).toEqual(["primary-default-sizes:rest"]);
    expect(
      host.querySelectorAll(
        "[data-dms-workshop-row='button:neutral-link'] [data-dms-workshop-sample]",
      ),
    ).toHaveLength(family("buttons").states.length);
  });
});
