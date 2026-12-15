import { describe, expect, it } from "vitest";
import {
  DOT_GRID,
  dotGridStyle,
} from "../layers/dms-ui/app/entries/utils/dotGrid";
import { styleLayers, worldDots, type WorldDot } from "./helpers/dot-grid";

const ZOOMS = [0.03, 0.05, 0.1, 0.17, 0.25, 0.37, 0.5, 0.75, 1, 1.5, 2];
const PANS = [
  { x: 0, y: 0 },
  { x: 37.5, y: -53.25 },
  { x: -1234.7, y: 911.3 },
];
/** Half the side of the world square the tests read, in world px: 100 cells of the grid. */
const HALF_WORLD = 1200;

/** Which cell of the 24px world grid `value` is the middle of, or `undefined` off the middles. */
function cellOf(value: number): number | undefined {
  const cell = (value - DOT_GRID.gap / 2) / DOT_GRID.gap;
  return Math.abs(cell - Math.round(cell)) < 1e-6
    ? Math.round(cell)
    : undefined;
}

const dotsAt = (view: { x: number; y: number; zoom: number }) =>
  worldDots(styleLayers(dotGridStyle(view)), view, HALF_WORLD);

/** How much of the grid's colour each world cell's dot is drawn in. */
function opacityByCell(dots: readonly WorldDot[]): Map<string, number> {
  const field = new Map<string, number>();
  for (const dot of dots) {
    const key = `${cellOf(dot.x)},${cellOf(dot.y)}`;
    field.set(key, (field.get(key) ?? 0) + dot.opacity);
  }
  return field;
}

/** The screen gaps between the dots drawn on one row of the world, left to right. */
function rowGaps(dots: readonly WorldDot[], zoom: number): number[] {
  const xs = dots
    .filter((dot) => cellOf(dot.y) === 0)
    .map((dot) => dot.x)
    .sort((a, b) => a - b);
  return xs.slice(1).map((x, index) => (x - (xs[index] ?? x)) * zoom);
}

describe("the dots of the mockup canvases on the world", () => {
  it.each(ZOOMS)(
    "sit at the middle of a 24px world cell at %s, wherever the canvas pans (fails when the step on the screen is rounded, or the tile's phase is a screen offset that slides as the zoom changes)",
    (zoom) => {
      for (const pan of PANS) {
        const dots = dotsAt({ ...pan, zoom });

        expect(dots.length).toBeGreaterThan(0);
        expect(
          dots.filter(
            (dot) => cellOf(dot.x) === undefined || cellOf(dot.y) === undefined,
          ),
        ).toEqual([]);
      }
    },
  );

  it.each(ZOOMS)(
    "keep dots 12px apart or more on the screen at %s, and the ones in full colour 24px apart or more (fails when a zoomed-out grid packs its dots into a haze)",
    (zoom) => {
      const dots = dotsAt({ x: 0, y: 0, zoom });
      const shown = rowGaps(
        dots.filter((dot) => dot.opacity > 0),
        zoom,
      );
      const full = rowGaps(
        dots.filter((dot) => dot.opacity === 1),
        zoom,
      );

      expect(Math.min(...shown)).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(Math.min(...full)).toBeGreaterThanOrEqual(24 - 1e-6);
    },
  );
});

/** Zooms where the fine lattice's step on the screen crosses 12px, and 100%, where its extra dots reach full colour. */
const THRESHOLDS = [1, 0.5, 0.25, 0.125, 0.0625, 0.03125];
const SLIVER = 1e-4;

describe("the density of the dots across a threshold", () => {
  it.each(THRESHOLDS)(
    "changes by a sliver when the zoom crosses %s by a sliver, at every dot of the world (fails when every other dot appears or vanishes at once)",
    (zoom) => {
      const view = { x: 13, y: -7 };
      const below = opacityByCell(
        dotsAt({ ...view, zoom: zoom * (1 - SLIVER) }),
      );
      const above = opacityByCell(
        dotsAt({ ...view, zoom: zoom * (1 + SLIVER) }),
      );
      const cells = new Set([...below.keys(), ...above.keys()]);

      expect(cells.size).toBeGreaterThan(0);
      for (const cell of cells) {
        expect(
          Math.abs((below.get(cell) ?? 0) - (above.get(cell) ?? 0)),
        ).toBeLessThan(0.01);
      }
    },
  );

  it.each(THRESHOLDS)(
    "draws the dot at one size on either side of %s (fails when the dot doubles or halves at a threshold)",
    (zoom) => {
      const radii = new Set(
        [zoom * (1 - SLIVER), zoom * (1 + SLIVER)].flatMap((side) =>
          styleLayers(dotGridStyle({ x: 0, y: 0, zoom: side })).map((layer) =>
            layer.radius.toFixed(3),
          ),
        ),
      );

      expect(radii.size).toBe(1);
    },
  );
});
