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

/** How the grid lands on the screen at a view. */
export interface DotGridTile {
  /** Whole pixels between two drawn dots on the screen. */
  step: number;
  /** How large the dot is drawn against its size at zoom 1: `step` / `gap`, so the screen pattern keeps its proportions at every zoom. */
  scale: number;
  /** How far the tile is shifted back from the view's origin, in screen pixels: Vue Flow's phase for the dots of the zoom-1 lattice. */
  shift: number;
}

const FLAT_VIEW: DotGridView = { x: 0, y: 0, zoom: 1 };

/** The least step between two dots on the screen, in px. */
const MIN_STEP_PX = 12;

const radius = DOT_GRID.size / 2;
const DOT_EDGE_PX = 0.75;

/**
 * The tile of a grid of `gap` at `zoom`, at a constant density on the screen:
 * while the zoomed gap is under {@link MIN_STEP_PX}, every other dot of the
 * lattice is drawn, as many times as it takes to reach it, and the step is
 * rounded to whole pixels, so the tiles never fall between two pixels.
 */
export function dotGridTile(
  zoom: number,
  gap: number = DOT_GRID.gap,
): DotGridTile {
  const span = gap * zoom;
  const doublings = Math.max(0, Math.ceil(Math.log2(MIN_STEP_PX / span)));
  const step = Math.round(span * 2 ** doublings);
  return { step, scale: step / gap, shift: 1 + span / 2 };
}

/**
 * The CSS background that draws {@link DOT_GRID} on a surface seen through
 * `view`, in {@link dotGridTile}'s tile. It repeats the tile Vue Flow's
 * `<Background variant="dots">` draws, at the same phase, so a dot sits where
 * the flow canvas would put it, its soft edge scaled with it.
 */
export function dotGridStyle(view: DotGridView = FLAT_VIEW) {
  const { step, scale, shift } = dotGridTile(view.zoom);
  const dotRadius = radius * scale;
  const edge = dotRadius + DOT_EDGE_PX * scale;
  return {
    backgroundImage: `radial-gradient(circle at ${dotRadius}px ${dotRadius}px, ${DOT_GRID.color} ${dotRadius}px, transparent ${edge}px)`,
    backgroundSize: `${step}px ${step}px`,
    backgroundPosition: `${view.x - shift}px ${view.y - shift}px`,
  };
}
