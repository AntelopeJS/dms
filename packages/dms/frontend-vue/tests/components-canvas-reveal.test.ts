// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref, shallowRef } from "vue";
import { useComponentsCanvas } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import type { MockupMode } from "../layers/dms-ui/app/entries/utils/mockupModes";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { mountTab, type MountedTab } from "./helpers/mockup-mode-canvas";
import { openSearch, pickInSearch } from "./helpers/mockup-search-pick";

function makeCanvas() {
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  return useComponentsCanvas({
    name: "shop",
    mode: ref<MockupMode>("design"),
    cards: shallowRef(buildCanvasCards(CANVAS_BLOCKS, [])),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the camera's fit after a selection on the Design system canvas", () => {
  it("is owed to a selection made through a list, the keyboard or Pages (fails when every selection stops owing a fit)", () => {
    const canvas = makeCanvas();

    canvas.select({ card: "block:TableView" });

    expect(canvas.owed.value).toEqual({ card: "block:TableView" });
  });

  it("is not owed to a selection made without a reveal, as a click on a card is (fails when a click on the canvas still owes the camera a fit)", () => {
    const canvas = makeCanvas();

    canvas.select({ card: "block:TableView" }, { reveal: false });

    expect(canvas.selected.value).toEqual({ card: "block:TableView" });
    expect(canvas.owed.value).toBeUndefined();
  });

  it("drops a fit still owed when a click selects another card, so the camera never jumps to the card let go of (fails when the pending fit survives the click)", () => {
    const canvas = makeCanvas();
    canvas.select({ card: "block:TableView" });
    expect(canvas.owed.value).toBeDefined();

    canvas.select({ card: "buttons" }, { reveal: false });

    expect(canvas.owed.value).toBeUndefined();
  });
});

describe("the camera of the Design system canvas on a selection", () => {
  let tab: MountedTab | undefined;

  afterEach(() => {
    tab?.unmount();
    tab = undefined;
  });

  const card = (id: string) =>
    tab?.find(`[data-dms-component-card="${id}"]`)?.click();

  it("stays where it is on a click on a card, and fits the card the search selects (fails when a click on the canvas fits the camera, or a pick in the search stops fitting)", async () => {
    tab = await mountTab("design", undefined, CANVAS_BLOCKS, undefined, {
      cardLayout: true,
    });
    const before = tab.camera();

    card("block:TableView");
    await tab.measure();
    expect(tab.camera()).toEqual(before);
    expect(tab.find("[data-dms-component-card][data-selected]")).not.toBeNull();

    await pickInSearch(
      tab.viewer.host,
      await openSearch(tab.viewer.host),
      "Table view",
    );
    await tab.measure();
    expect(tab.camera()).not.toEqual(before);
  });
});
