// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, type App } from "vue";
import AtomVariants from "../layers/dms-ui/app/build/components/block-preview/design-system/components/AtomVariants.vue";
import {
  REGISTRY_FAMILIES,
  type RegistryFamily,
  type RegistryVariant,
  type SampleState,
} from "../layers/dms-ui/app/entries/utils/designRegistry";
import { defined } from "./helpers/defined";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const BUTTONS = defined(
  REGISTRY_FAMILIES.find((family) => family.id === "buttons"),
);
const BADGES = defined(
  REGISTRY_FAMILIES.find((family) => family.id === "badges"),
);
const OUTLINE = "button:neutral-outline";

let app: App | undefined;
let host: HTMLElement;
let picks: string[];
let reachedCard: number;

function mount(family: RegistryFamily): void {
  picks = [];
  reachedCard = 0;
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(
        "article",
        { onClick: () => (reachedCard += 1) },
        h(AtomVariants, {
          family,
          selected: undefined,
          focused: undefined,
          onPick: (sample: RegistryVariant, state: SampleState) =>
            picks.push(`${sample.atom}:${sample.variant}:${state}`),
        }),
      ),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(host);
}

const row = (key: string) =>
  defined(host.querySelector<HTMLElement>(`[data-dms-workshop-row="${key}"]`));

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: String, te: () => false }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

describe("the variant rows of an atom card", () => {
  it("select the variant at rest on a click on the row itself, between its cells, or on its label, and the card is not selected over it (fails when only a state cell picks, or the click goes on to select the card alone)", async () => {
    mount(BUTTONS);
    await nextTick();
    const target = row(OUTLINE);
    const label = defined(
      target.querySelector<HTMLElement>("[data-dms-workshop-label]"),
    );

    target.click();
    label.click();

    expect(picks).toEqual([`${OUTLINE}:rest`, `${OUTLINE}:rest`]);
    expect(reachedCard).toBe(0);
  });

  it("select the exact state of the cell a click lands on, once, and not the rest state its row would (fails when a cell's click also reaches its row)", async () => {
    mount(BUTTONS);
    await nextTick();

    for (const state of BUTTONS.states) {
      picks.length = 0;
      defined(
        host.querySelector<HTMLElement>(
          `[data-dms-workshop-sample="${OUTLINE}:${state}"]`,
        ),
      ).click();
      expect(picks, state).toEqual([`${OUTLINE}:${state}`]);
    }
    expect(reachedCard).toBe(0);
  });

  it("highlight the whole row, its label and every cell inside it, under the pointer, and show the pointer cursor over it (fails when the highlight sits on the cells alone)", async () => {
    mount(BUTTONS);
    await nextTick();
    const target = row(OUTLINE);

    expect(target.classList.contains("hover:bg-elevated/50")).toBe(true);
    expect(target.classList.contains("cursor-pointer")).toBe(true);
    const label = target.querySelector("[data-dms-workshop-label]");
    const cells = [...target.querySelectorAll("[data-dms-workshop-sample]")];
    expect(label).not.toBeNull();
    expect(cells).toHaveLength(BUTTONS.states.length);
    for (const part of [label, ...cells]) {
      expect(part?.closest("[data-dms-workshop-row]")).toBe(target);
    }
  });

  it("select a variant of an atom drawn in one state, from anywhere on its figure, at rest", async () => {
    mount(BADGES);
    await nextTick();

    defined(
      host.querySelector<HTMLElement>("[data-dms-workshop-label]"),
    ).click();

    expect(picks).toEqual([
      `${defined(BADGES.variants[0]).atom}:${defined(BADGES.variants[0]).variant}:rest`,
    ]);
    expect(reachedCard).toBe(0);
  });
});
