/** The dot grid of the DMS canvases: the flow canvas's background and the mockup viewer's. */
export const DOT_GRID = Object.freeze({
  /** Step between two dots, in px at zoom 1. */
  gap: 24,
  /** Diameter of a dot, in px at zoom 1. */
  size: 1.4,
  /** A mid-tone of the dimmed text token at half opacity, which reads on the light canvas and on the dark one alike. */
  color: "color-mix(in srgb, var(--ui-text-dimmed) 50%, transparent)",
});

/** Where a canvas looks: screen = `x` + world × `zoom`, as Vue Flow's viewport and the Overview's camera both measure it. */
export interface DotGridView {
  x: number;
  y: number;
  zoom: number;
}

/** One tile-sized share of the dots, which a canvas repeats every `step` pixels. */
export interface DotGridLayer {
  /** Pixels between two dots of the layer on the screen, along each axis. */
  step: number;
  /** How far the layer's tile starts back from the view's origin, in screen pixels, in (0, `step`]: the tile draws its dot at its top left corner, `radius` from each edge. */
  shiftX: number;
  shiftY: number;
  /** The share of the dot's colour the layer draws, from 0 to 1. */
  opacity: number;
}

/** How the grid lands on the screen at a zoom. */
export interface DotGridTile {
  /** How large the dot is drawn against its size at zoom 1. */
  scale: number;
  /** The dot's radius on the screen, in px. */
  radius: number;
  /** The fine lattice alone once its dots are drawn in full; else the coarse lattice at full colour, then the three dots the fine lattice adds in each coarse tile, which fade in as the canvas zooms in. */
  layers: readonly DotGridLayer[];
}

const FLAT_VIEW: DotGridView = { x: 0, y: 0, zoom: 1 };

/** The step on the screen where a fine lattice's extra dots have faded out, in px: they are drawn in full from twice this step. */
const MIN_STEP_PX = 12;

/** Where the dots sit in the world: at the middle of every `gap`-wide cell, so the lattices of every density share them. */
const LATTICE_ANCHOR = 0.5;

/** The fine lattice's dots that the coarse lattice lacks in each of its tiles, in fine steps along each axis. */
const EXTRA_DOTS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
];

const DOT_EDGE_PX = 0.75;

/** `value` wrapped into (0, `step`]. */
function wrap(value: number, step: number): number {
  const rest = ((value % step) + step) % step;
  return rest === 0 ? step : rest;
}

/**
 * The tile of a grid of `gap` and `size` at `zoom`. Its dots sit on the world
 * lattice of `gap`, at the middle of every cell, at any zoom. Below 100% the
 * grid draws two levels of that lattice: the coarse one, whose step stays
 * between 24px and 48px on the screen, and the fine one at half its step,
 * whose extra dots fade from full at 24px to none at {@link MIN_STEP_PX}, so
 * the density changes smoothly across a level. The dot keeps its size on the
 * screen below 100% and grows with the zoom above.
 */
export function dotGridTile(
  zoom: number,
  gap: number = DOT_GRID.gap,
  size: number = DOT_GRID.size,
): DotGridTile {
  const span = gap * zoom;
  const level = Math.max(0, Math.ceil(Math.log2(MIN_STEP_PX / span)));
  const fine = span * 2 ** level;
  const fade = Math.min(1, Math.max(0, Math.log2(fine / MIN_STEP_PX)));
  const scale = Math.max(1, zoom);
  const radius = (size * scale) / 2;
  const layer = (
    step: number,
    [dx, dy]: readonly [number, number],
    opacity: number,
  ): DotGridLayer => ({
    step,
    shiftX: wrap(radius - span * LATTICE_ANCHOR - dx * fine, step),
    shiftY: wrap(radius - span * LATTICE_ANCHOR - dy * fine, step),
    opacity,
  });
  const layers =
    fade === 1
      ? [layer(fine, [0, 0], 1)]
      : [
          layer(2 * fine, [0, 0], 1),
          ...EXTRA_DOTS.map((dot) => layer(2 * fine, dot, fade)),
        ];
  return { scale, radius, layers };
}

/** `color` drawn at `opacity` of its own alpha. */
export function dotGridColor(opacity: number, color: string = DOT_GRID.color) {
  return opacity === 1
    ? color
    : `color-mix(in srgb, ${color} ${opacity * 100}%, transparent)`;
}

/**
 * The CSS background that draws {@link DOT_GRID} on a surface seen through
 * `view`, one background layer per {@link dotGridTile} layer. It draws the
 * dots Vue Flow's `<Background variant="dots">` draws on the flow canvas, at
 * the same place, their soft edge scaled with them.
 */
export function dotGridStyle(view: DotGridView = FLAT_VIEW) {
  const { scale, radius, layers } = dotGridTile(view.zoom);
  const edge = radius + DOT_EDGE_PX * scale;
  return {
    backgroundImage: layers
      .map(
        ({ opacity }) =>
          `radial-gradient(circle at ${radius}px ${radius}px, ${dotGridColor(opacity)} ${radius}px, transparent ${edge}px)`,
      )
      .join(", "),
    backgroundSize: layers.map(({ step }) => `${step}px ${step}px`).join(", "),
    backgroundPosition: layers
      .map(({ shiftX, shiftY }) => `${view.x - shiftX}px ${view.y - shiftY}px`)
      .join(", "),
  };
}
