// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DOT_GRID,
  dotGridStyle,
} from "../layers/dms-ui/app/entries/utils/dotGrid";
import { canvasColours, themeValue } from "./helpers/dashboard-canvas-colours";
import { defined } from "./helpers/defined";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";
import { flush, type MountedViewer } from "./helpers/mockup-runtime";

let viewer: MountedViewer;

const driver = overviewDriver(() => viewer);

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
});

/** Puts the dashboard in `scheme`, and lets the viewer's observer of the `<html>` class see it. */
async function inScheme(scheme: "light" | "dark"): Promise<void> {
  document.documentElement.classList.toggle("dark", scheme === "dark");
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flush();
}

/** The three properties of the dot grid a canvas draws, as its style holds them. */
function dotsOf(element: HTMLElement) {
  const { backgroundImage, backgroundSize, backgroundPosition } = element.style;
  return { backgroundImage, backgroundSize, backgroundPosition };
}

async function mountOverview(): Promise<HTMLElement> {
  ({ viewer } = await mountOverviewViewer(3, [], { name: "demo" }));
  await driver.measure();
  return defined(driver.overview());
}

async function mountPage(): Promise<HTMLElement> {
  ({ viewer } = await mountOverviewViewer(3));
  await driver.measure();
  return defined(driver.find("[data-dms-mockup-canvas]"));
}

/** The zoom the page's frame is drawn at, from its stage's transform. */
function pageZoomOf(): number {
  const stage = defined(viewer.iframe.parentElement);
  return Number(/scale\(([\d.e-]+)\)/.exec(stage.style.transform)?.[1]);
}

describe.each(["light", "dark"] as const)(
  "the dots behind the mockup canvases in the %s scheme",
  (scheme) => {
    it("draw the shared grid at the Overview's camera, as it pans and zooms (fails when the Overview draws a grid of its own, or leaves it where the camera was)", async () => {
      const canvas = await mountOverview();
      await inScheme(scheme);

      expect(dotsOf(canvas)).toEqual(dotGridStyle(driver.camera()));
      await driver.wheel({ deltaX: 40, deltaY: 90 });
      expect(dotsOf(canvas)).toEqual(dotGridStyle(driver.camera()));
      await driver.wheel({ ctrlKey: true, deltaY: -20, clientX: 300 });
      expect(dotsOf(canvas)).toEqual(dotGridStyle(driver.camera()));
    });

    it("draw the shared grid behind the page, scaled by its zoom and scrolled with its content (fails when the page keeps the grid at 100% as it zooms, or does not scroll it with the content)", async () => {
      const canvas = await mountPage();
      await inScheme(scheme);

      expect(canvas.classList).toContain("bg-local");
      expect(dotsOf(canvas)).toEqual(
        dotGridStyle({ x: 0, y: 0, zoom: pageZoomOf() }),
      );
      defined(driver.find("[data-dms-canvas-zoom-in]")).click();
      await flush();
      expect(pageZoomOf()).toBeGreaterThan(0.9375);
      expect(dotsOf(canvas)).toEqual(
        dotGridStyle({ x: 0, y: 0, zoom: pageZoomOf() }),
      );
    });

    it("are the same dots on the Overview and on the page at the same zoom (fails when one canvas draws a tile, a size or a colour of its own)", async () => {
      const overview = await mountOverview();
      await inScheme(scheme);
      driver.find("[data-dms-canvas-zoom-level]")?.click();
      await flush();
      const overviewDots = dotsOf(overview);
      viewer.unmount();

      const page = await mountPage();
      await inScheme(scheme);
      driver.find("[data-dms-canvas-zoom-level]")?.click();
      await flush();
      const pageDots = dotsOf(page);

      expect(pageDots.backgroundImage).toBe(overviewDots.backgroundImage);
      expect(pageDots.backgroundSize).toBe(overviewDots.backgroundSize);
      expect(pageDots.backgroundSize).toBe("24px 24px");
    });
  },
);

/** The tile `dotGridStyle` draws at `zoom`: the step between two dots on screen, and where the dot's solid core and its soft edge end. */
function tileAt(zoom: number) {
  const style = dotGridStyle({ x: 0, y: 0, zoom });
  const [, core, edge] = defined(
    / ([\d.]+)px, transparent ([\d.]+)px\)$/.exec(style.backgroundImage),
  );
  return {
    step: Number.parseFloat(style.backgroundSize),
    core: Number(core),
    edge: Number(edge),
  };
}

const ZOOMS = [0.02, 0.05, 0.1, 0.25, 0.4, 0.5, 0.75, 1, 2];

describe("the dot grid as a canvas zooms", () => {
  it("keeps whole-pixel dots at least 12px apart at 5% (fails when the step is the gap scaled by the zoom alone, 1.2px at 5%, whose tiles merge into blocks)", () => {
    const { step } = tileAt(0.05);

    expect(Number.isInteger(step)).toBe(true);
    expect(step).toBeGreaterThanOrEqual(12);
  });

  it.each(ZOOMS)(
    "draws every other dot of the lattice, not new ones, below 12px at %s (fails when a zoomed-out step leaves the lattice or stays under 12px)",
    (zoom) => {
      const { step } = tileAt(zoom);
      const span = DOT_GRID.gap * zoom;
      const doublings = Math.round(Math.log2(step / span));

      expect(Number.isInteger(step)).toBe(true);
      expect(step).toBeGreaterThanOrEqual(12);
      expect(doublings).toBeGreaterThanOrEqual(0);
      expect(Math.abs(step - span * 2 ** doublings)).toBeLessThanOrEqual(0.5);
      if (span >= 12) expect(doublings).toBe(0);
    },
  );

  it.each(ZOOMS)(
    "draws the dot and its soft edge at the same share of the step at %s as at 100% (fails when the soft edge keeps one size on screen whatever the zoom)",
    (zoom) => {
      const flat = tileAt(1);
      const tile = tileAt(zoom);

      expect(tile.core / tile.step).toBeCloseTo(flat.core / flat.step, 6);
      expect(tile.edge / tile.step).toBeCloseTo(flat.edge / flat.step, 6);
    },
  );
});

function channels(hex: string): number[] {
  return [1, 3, 5].map((start) =>
    Number.parseInt(hex.slice(start, start + 2), 16),
  );
}

function luminance(rgb: readonly number[]): number {
  const [red = 0, green = 0, blue = 0] = rgb.map((value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The dot's colour in `scheme`: the dimmed text token it mixes with transparent, resolved against that scheme's theme values, and the share of it that stays. */
function dotInk(scheme: "light" | "dark") {
  const [, variable, share] = defined(
    /^color-mix\(in srgb, var\((--[\w-]+)\) ([\d.]+)%, transparent\)$/.exec(
      DOT_GRID.color,
    ),
  );
  return {
    rgb: channels(themeValue(scheme, defined(variable))),
    alpha: Number(share) / 100,
  };
}

/** The contrast ratio of the dot, blended over `canvas`, against `canvas`. */
function dotContrast(scheme: "light" | "dark"): number {
  const canvas = canvasColours()[scheme];
  const { rgb, alpha } = dotInk(scheme);
  const base = channels(canvas);
  const dot = rgb.map(
    (value, index) => value * alpha + (base[index] ?? 0) * (1 - alpha),
  );
  const [lighter = 0, darker = 0] = [luminance(dot), luminance(base)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

describe("the dot grid's colour", () => {
  it.each(["light", "dark"] as const)(
    "reads on the canvas of the %s scheme, which the dots of both canvases share (fails when the dots are too faint to see on one of the two canvas colours)",
    (scheme) => {
      expect(dotContrast(scheme)).toBeGreaterThanOrEqual(1.5);
    },
  );
});
