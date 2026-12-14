// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref, shallowRef } from "vue";
import { useComponentsCanvas } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupMode } from "../layers/dms-ui/app/entries/utils/mockupModes";
import { useRealDataEngine } from "./fixtures/dataEngine";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { stubObservers } from "./helpers/fake-observers";

const BOARD = { width: 1088, height: 1600 };
const CARD = {
  id: "buttons",
  rect: { x: 1288, y: 0, width: 640, height: 400 },
};

function makeCanvas(mode: MockupMode = "design") {
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  return useComponentsCanvas({
    name: "shop",
    mode: ref<MockupMode>(mode),
    cards: shallowRef(buildCanvasCards(CANVAS_BLOCKS, [])),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the frames of the Design system canvas", () => {
  it("lists the board's frame first, at the world's origin, then the cards', and keeps the board out of the cards' own frames (fails when the keyboard walk, the links or a card's fit would see the board)", () => {
    const canvas = makeCanvas();

    canvas.place([CARD]);
    canvas.placeBoard(BOARD);

    expect(canvas.board.value).toEqual({
      id: "board",
      rect: { x: 0, y: 0, ...BOARD },
    });
    expect(canvas.worldFrames.value.map((frame) => frame.id)).toEqual([
      "board",
      "buttons",
    ]);
    expect(canvas.frames.value.map((frame) => frame.id)).toEqual(["buttons"]);
  });

  it("has no board frame while the board is not drawn, and forgets it once it is not (fails when a board that went away still holds its place in the world)", () => {
    const canvas = makeCanvas();
    canvas.place([CARD]);

    expect(canvas.worldFrames.value.map((frame) => frame.id)).toEqual([
      "buttons",
    ]);

    canvas.placeBoard(BOARD);
    canvas.placeBoard(undefined);

    expect(canvas.board.value).toBeUndefined();
    expect(canvas.worldFrames.value.map((frame) => frame.id)).toEqual([
      "buttons",
    ]);
  });

  it("keeps the same frame while the board is measured at the size it has, and follows a new size (fails when every measure replaces the world's frames)", () => {
    const canvas = makeCanvas();
    canvas.placeBoard(BOARD);
    const first = canvas.worldFrames.value;

    canvas.placeBoard({ ...BOARD });
    expect(canvas.worldFrames.value).toBe(first);

    canvas.placeBoard({ width: BOARD.width, height: 2000 });
    expect(canvas.board.value?.rect.height).toBe(2000);
  });

  it("gives the minimap the world's frames, the camera's view and the viewport's size, and the pan a click on it drives (fails when the minimap draws the cards without the board)", () => {
    const canvas = makeCanvas();
    canvas.place([CARD]);
    canvas.placeBoard(BOARD);

    expect(canvas.minimap.frames).toBe(canvas.worldFrames);
    expect(canvas.minimap.camera).toBe(canvas.camera);
    expect(canvas.minimap.viewport.value).toEqual({ width: 0, height: 0 });
    expect(canvas.minimap.panBy).toBe(canvas.panBy);
  });

  it("is open on the Design system tab alone (fails when the canvas opens on Pages or on a tab that is gone)", () => {
    expect(makeCanvas("design").isOpen.value).toBe(true);
    expect(makeCanvas("pages").isOpen.value).toBe(false);
  });
});

describe("the camera of the Design system canvas", () => {
  function canvasOf(name: string) {
    return useComponentsCanvas({
      name,
      mode: ref<MockupMode>("design"),
      cards: shallowRef(buildCanvasCards(CANVAS_BLOCKS, [])),
    });
  }

  it("remembers where the person moved it for the next visit of the same mockup, and starts another mockup's on its own (fails when each visit starts again, or two mockups share a camera)", () => {
    stubObservers();
    useRealDataEngine();
    const first = canvasOf("shop");
    first.panBy(120, 40);
    const moved = { ...first.camera.value };

    expect(canvasOf("shop").camera.value).toEqual(moved);
    expect(canvasOf("studio").camera.value).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
