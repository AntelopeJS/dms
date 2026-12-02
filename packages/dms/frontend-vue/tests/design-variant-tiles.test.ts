// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import VariantTiles from "../layers/dms-ui/app/build/components/block-preview/design-system/components/VariantTiles.vue";
import type { RegistryVariant } from "../layers/dms-ui/app/build/utils/designRegistry";
import { UButton, UIcon, UInput } from "./helpers/mockup-runtime";

/** Stands in for Nuxt UI's popover: its trigger toggles it, and its content shows while it is open. */
const UPopover: FunctionalComponent<{ open?: boolean }, ["update:open"]> = (
  props,
  { slots, emit },
) =>
  h("div", [
    h(
      "span",
      { onClick: () => emit("update:open", !props.open) },
      slots.default?.(),
    ),
    props.open ? slots.content?.() : null,
  ]);
UPopover.props = ["open"];
UPopover.emits = ["update:open"];

const UTooltip: FunctionalComponent = (_props, { slots }) => slots.default?.();
const UBadge: FunctionalComponent = (_props, { attrs }) => h("span", attrs);

const badge = (variant: string): RegistryVariant => ({
  atom: "badge",
  variant,
});
const EIGHT = [
  "primary-solid",
  "secondary-solid",
  "success-solid",
  "info-solid",
  "warning-solid",
  "error-solid",
  "neutral-solid",
  "neutral-outline",
].map(badge);

let app: App | undefined;
let host: HTMLElement;
let picked: string[];

async function mount(
  variants: readonly RegistryVariant[],
  variant: RegistryVariant,
): Promise<void> {
  picked = [];
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(VariantTiles, {
        variant,
        variants,
        usages: [],
        scheme: "light",
        onPick: (sample: RegistryVariant) => picked.push(sample.variant),
      }),
  });
  app.component("UTooltip", UTooltip);
  app.component("UPopover", UPopover);
  app.component("UInput", UInput);
  app.component("UButton", UButton);
  app.component("UBadge", UBadge);
  app.component("UIcon", UIcon);
  app.mount(host);
  await nextTick();
}

const tiles = (): string[] =>
  [...host.querySelectorAll<HTMLElement>("[data-dms-components-variant]")].map(
    (tile) => tile.dataset.dmsComponentsVariant ?? "",
  );
const more = () =>
  host.querySelector<HTMLElement>("[data-dms-components-variant-more]");
const options = (): string[] =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "[data-dms-components-variant-option]",
    ),
  ].map((option) => option.dataset.dmsComponentsVariantOption ?? "");

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
    te: () => false,
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("the variant tiles", () => {
  it("shows every variant of a family of six, with no +N tile (fails when a short family hides a variant behind a list)", async () => {
    await mount(EIGHT.slice(0, 6), badge("primary-solid"));

    expect(tiles()).toHaveLength(6);
    expect(more()).toBeNull();
  });

  it("shows five tiles and a +N tile past six variants (fails when a long family pushes the inspector's controls out of sight)", async () => {
    await mount(EIGHT, badge("primary-solid"));

    expect(tiles()).toEqual(
      EIGHT.slice(0, 5).map((sample) => `badge:${sample.variant}`),
    );
    expect(more()?.textContent).toContain("+3");
  });

  it("keeps the tuned variant among the tiles when it comes after the fifth (fails when the selection hides behind +N)", async () => {
    await mount(EIGHT, badge("neutral-outline"));

    expect(tiles()).toContain("badge:neutral-outline");
    expect(tiles()).toHaveLength(5);
    expect(
      host
        .querySelector("[data-dms-components-variant='badge:neutral-outline']")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("lists every variant behind +N, narrowed by a search on their names, and picks one (fails when a hidden variant cannot be found or chosen)", async () => {
    await mount(EIGHT, badge("primary-solid"));
    more()?.click();
    await nextTick();
    expect(options()).toHaveLength(8);

    const search = document.querySelector<HTMLInputElement>(
      "[data-dms-components-variant-search]",
    );
    if (!search) throw new Error("the list has no search");
    search.value = "neutral";
    search.dispatchEvent(new Event("input"));
    await nextTick();
    expect(options()).toEqual(["badge:neutral-solid", "badge:neutral-outline"]);

    document
      .querySelector<HTMLElement>(
        "[data-dms-components-variant-option='badge:neutral-outline']",
      )
      ?.click();
    await nextTick();
    expect(picked).toEqual(["neutral-outline"]);
    expect(options()).toEqual([]);
  });
});
