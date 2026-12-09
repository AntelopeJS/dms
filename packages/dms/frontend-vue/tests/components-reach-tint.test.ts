// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, type App } from "vue";
import ComponentCard from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentCard";
import type { CardReach } from "../layers/dms-ui/app/entries/utils/canvasReach";
import {
  buildCanvasCards,
  type ComponentCard as Card,
} from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { defined } from "./helpers/defined";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const cardById = buildCanvasCards(CANVAS_BLOCKS, []).byId;
let app: App | undefined;
let host: HTMLElement;
const reach = ref<CardReach>();

async function mount(card: Card, isSelected: boolean): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(ComponentCard, {
        card,
        scheme: "light",
        pages: 3,
        variant: isSelected ? "button:primary-default" : undefined,
        focusedCell: undefined,
        isSelected,
        reach: reach.value,
        isLinked: false,
        isDimmed: false,
      }),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(host);
  await nextTick();
}

const marks = () => [
  ...host.querySelectorAll<HTMLElement>("[data-dms-canvas-mark=reach]"),
];
const body = () =>
  defined(host.querySelector<HTMLElement>("[data-dms-component-card-body]"));
const selectedRow = () =>
  defined(
    host.querySelector<HTMLElement>("[data-dms-workshop-row][aria-current]"),
  );
const title = () =>
  defined(host.querySelector<HTMLElement>("[data-dms-component-card-title]"));

beforeEach(() => {
  reach.value = undefined;
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    te: () => false,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("what a hovered Apply to reaches, in a card", () => {
  it("tints a card reached whole once, inside its body, and the selected row keeps its ring with the tint showing through (fails when each row draws its own outline, or the selected row's ground hides that it is reached)", async () => {
    await mount(defined(cardById("buttons")), true);
    expect(selectedRow().className).toContain("bg-elevated/70");

    reach.value = { kind: "card" };
    await nextTick();

    expect(marks().map((mark) => mark.dataset.dmsCanvasMarkFor)).toEqual([
      "card",
    ]);
    expect(body().contains(defined(marks()[0]))).toBe(true);
    expect(selectedRow().className).toContain("ring-1");
    expect(selectedRow().className).not.toContain("bg-elevated/70");
  });

  it("draws one band per run it is given, inside the body, under the samples (fails when bands are drawn over the canvas, where they meet the card's ring)", async () => {
    reach.value = {
      kind: "bands",
      bands: [
        { x: 12, y: 40, width: 616, height: 104 },
        { x: 12, y: 196, width: 616, height: 52 },
      ],
    };
    await mount(defined(cardById("buttons")), false);

    expect(marks()).toHaveLength(2);
    expect(marks().every((mark) => body().contains(mark))).toBe(true);
    expect(marks()[0]?.style.height).toBe("104px");
  });

  it("pads each instance of a molecule with its own corners (fails when a pad ignores the shape of the button it marks)", async () => {
    reach.value = {
      kind: "pads",
      pads: [{ x: 300, y: 8, width: 60, height: 28, radius: "9999px" }],
    };
    await mount(defined(cardById("block:SearchToolbar")), false);

    expect(marks()).toHaveLength(1);
    expect(body().contains(defined(marks()[0]))).toBe(true);
    expect(marks()[0]?.style.borderRadius).toBe("9999px");
  });

  it("says the card is reached by its name in the accent, and lets every mark go once the preview ends (fails when the card is signalled by another ring, or a tint outlives the hover)", async () => {
    reach.value = { kind: "card" };
    await mount(defined(cardById("buttons")), false);
    expect(title().className).toContain("text-primary");

    reach.value = undefined;
    await nextTick();

    expect(marks()).toHaveLength(0);
    expect(title().className).not.toContain("text-primary");
    expect(
      host
        .querySelector("[data-dms-component-card]")
        ?.hasAttribute("data-reached"),
    ).toBe(false);
  });
});
