// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  annotation,
  flush,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

const VIEW = { x: 0, y: 0, width: 1000, height: 600 };
const PANEL = { x: 660, y: 12, width: 328, height: 420 };
const CARD = { width: 288, height: 160 };
const LAYER_WIDTH = 500;
const REM = 16;

let viewer: MountedViewer;
/** Where the pin of the open card is on the canvas. */
let pin = { x: 0, y: 0 };
let isPanelOpen = false;

const { find, openOverview } = overviewDriver(() => viewer);

/** jsdom lays nothing out: the canvas, the pins layer, the card and the panel get the boxes a browser would give them. */
const rectOf = (box: typeof VIEW) =>
  DOMRect.fromRect({
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  });

/** The point of the page the pin of `layer` is drawn on. */
function pointOf(layer: Element) {
  const drawn = layer.querySelector<HTMLElement>("button[data-dms-mockup-pin]");
  return {
    x: Number.parseFloat(drawn?.style.left ?? "0"),
    y: Number.parseFloat(drawn?.style.top ?? "0"),
  };
}

beforeEach(() => {
  isPanelOpen = false;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      if (this.matches("[data-dms-canvas-viewport]")) return rectOf(VIEW);
      if (this.matches("[data-dms-floating-panel]") && isPanelOpen) {
        return rectOf(PANEL);
      }
      if (this.matches("[data-dms-mockup-pins]")) {
        const point = pointOf(this);
        return rectOf({
          x: pin.x - point.x,
          y: pin.y - point.y,
          width: LAYER_WIDTH,
          height: 400,
        });
      }
      return rectOf({ x: 0, y: 0, width: 0, height: 0 });
    },
  );
  for (const [name, side] of [
    ["offsetWidth", "width"],
    ["offsetHeight", "height"],
  ] as const) {
    vi.spyOn(HTMLElement.prototype, name, "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.matches("[data-dms-mockup-pin-card]")) return CARD[side];
      return this.matches("[data-dms-mockup-pins]") ? LAYER_WIDTH : 0;
    });
  }
});

afterEach(() => {
  viewer.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const nextFrame = () =>
  new Promise((done) => requestAnimationFrame(() => done(undefined)));

/** Opens the card of a comment whose pin is at `at`, and returns where the card stands on the canvas. */
async function cardAt(at: { x: number; y: number }) {
  pin = at;
  const open = find('[data-dms-mockup-pin-card="a1"]');
  if (!open) {
    find('button[data-dms-mockup-pin="a1"]')?.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true }),
    );
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
  }
  await nextFrame();
  await nextFrame();
  await flush();
  const transform = find('[data-dms-mockup-pin-card="a1"]')?.style.transform;
  const [, x, unit, y] =
    /translate\((-?[\d.]+)(px|rem), (-?[\d.]+)(?:px|rem)\)/.exec(
      transform ?? "",
    ) ?? [];
  const size = unit === "rem" ? REM : 1;
  return { x: at.x + Number(x) * size, y: at.y + Number(y) * size };
}

async function mount(): Promise<void> {
  const mounted = await mountOverviewViewer(1, [
    annotation({ id: "a1", page: "p1", path: undefined }),
  ]);
  viewer = mounted.viewer;
  await viewer.publish("annotations", {
    annotations: mounted.runtime.notes,
  });
  await openOverview();
}

const isInside = (card: { x: number; y: number }) =>
  card.x >= 0 &&
  card.y >= 0 &&
  card.x + CARD.width <= VIEW.width &&
  card.y + CARD.height <= VIEW.height;

describe("the card of a pin on the canvas", () => {
  it("opens beside a pin away from the edges as it always did (fails when every card is moved)", async () => {
    await mount();

    expect(await cardAt({ x: 300, y: 300 })).toEqual({ x: 336, y: 268 });
  });

  it.each([
    ["right", { x: 960, y: 300 }],
    ["bottom", { x: 300, y: 590 }],
    ["top", { x: 300, y: 10 }],
  ])(
    "is whole in the canvas near the %s edge (fails when the canvas clips it)",
    async (_edge, at) => {
      await mount();

      expect(isInside(await cardAt(at))).toBe(true);
    },
  );

  it("moves beside the Comments panel once it covers the card's place, and back when it closes (fails when the panel hides the card, or the card stays moved)", async () => {
    await mount();
    const at = { x: 500, y: 300 };
    expect(await cardAt(at)).toEqual({ x: 536, y: 268 });

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    isPanelOpen = true;
    expect(await cardAt(at)).toEqual({ x: 204, y: 268 });

    isPanelOpen = false;
    expect(await cardAt(at)).toEqual({ x: 536, y: 268 });
  });
});
