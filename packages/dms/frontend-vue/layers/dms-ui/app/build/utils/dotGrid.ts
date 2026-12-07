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

const FLAT_VIEW: DotGridView = { x: 0, y: 0, zoom: 1 };

const radius = DOT_GRID.size / 2;
const DOT_EDGE_PX = 0.75;

/**
 * The CSS background that draws {@link DOT_GRID} on a surface seen through
 * `view`. It repeats the tile Vue Flow's `<Background variant="dots">` draws,
 * at the same phase, so a dot sits where the flow canvas would put it.
 */
export function dotGridStyle(view: DotGridView = FLAT_VIEW) {
  const step = DOT_GRID.gap * view.zoom;
  const shift = 1 + step / 2;
  const dotRadius = radius * view.zoom;
  return {
    backgroundImage: `radial-gradient(circle at ${dotRadius}px ${dotRadius}px, ${DOT_GRID.color} ${dotRadius}px, transparent ${dotRadius + DOT_EDGE_PX}px)`,
    backgroundSize: `${step}px ${step}px`,
    backgroundPosition: `${view.x - shift}px ${view.y - shift}px`,
  };
}
