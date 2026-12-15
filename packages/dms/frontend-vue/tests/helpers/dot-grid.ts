import { DOT_GRID } from "../../layers/dms-ui/app/entries/utils/dotGrid";
import { defined } from "./defined";

/** One layer of dots as it lands on the screen: its step, its dot's radius and colour, and where a dot's centre falls from the canvas's top left corner, within one step. */
export interface DrawnLayer {
  step: number;
  radius: number;
  color: string;
  originX: number;
  originY: number;
}

/** A dot drawn on the world, at a view. */
export interface WorldDot {
  x: number;
  y: number;
  /** The share of the grid's colour it is drawn in. */
  opacity: number;
  /** Its radius on the screen. */
  radius: number;
}

interface DotView {
  x: number;
  y: number;
  zoom: number;
}

const within = (value: number, step: number) => ((value % step) + step) % step;

const GRADIENT =
  /^radial-gradient\(circle at ([\d.]+)px ([\d.]+)px, (.+) ([\d.]+)px, transparent [\d.]+px\)$/;

/** The layers a CSS dot grid draws, read from its radial gradients: a dot's radius is its gradient's first colour stop, and its colour the stop's colour. */
export function styleLayers(style: {
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
}): DrawnLayer[] {
  const sizes = style.backgroundSize.split(",");
  const positions = style.backgroundPosition.split(",");
  return style.backgroundImage
    .split(/, (?=radial-gradient)/)
    .map((image, index) => {
      const [, centreX, centreY, color, radius] = defined(GRADIENT.exec(image));
      const step = Number.parseFloat(defined(sizes[index]));
      const [x, y] = defined(positions[index])
        .trim()
        .split(" ")
        .map(Number.parseFloat);
      return {
        step,
        radius: Number(radius),
        color: defined(color),
        originX: within(defined(x) + Number(centreX), step),
        originY: within(defined(y) + Number(centreY), step),
      };
    });
}

/** The layers Vue Flow's `<Background>`s draw under `host`, read from their SVG patterns. */
export function flowLayers(host: HTMLElement): DrawnLayer[] {
  return [...host.querySelectorAll("pattern")].map((pattern) => {
    const circle = defined(pattern.querySelector("circle"));
    const step = Number(pattern.getAttribute("width"));
    const [, shiftX, shiftY] = defined(
      /^translate\(-([\d.e-]+),-([\d.e-]+)\)$/.exec(
        pattern.getAttribute("patternTransform") ?? "",
      ),
    );
    const radius = Number(circle.getAttribute("r"));
    return {
      step,
      radius,
      color: defined(circle.getAttribute("fill")),
      originX: within(
        Number(pattern.getAttribute("x")) -
          Number(shiftX) +
          Number(circle.getAttribute("cx")),
        step,
      ),
      originY: within(
        Number(pattern.getAttribute("y")) -
          Number(shiftY) +
          Number(circle.getAttribute("cy")),
        step,
      ),
    };
  });
}

/** The share of {@link DOT_GRID}'s colour `color` draws: the colour itself, or the colour mixed with transparent. */
export function opacityOf(color: string): number {
  if (color === DOT_GRID.color) return 1;
  const prefix = `color-mix(in srgb, ${DOT_GRID.color} `;
  if (!color.startsWith(prefix) || !color.endsWith("%, transparent)")) {
    throw new TypeError(`Not a shade of the dot grid's colour: ${color}`);
  }
  return Number.parseFloat(color.slice(prefix.length)) / 100;
}

/** Every dot `layers` draw at `view` whose world position falls in the square from `-half` to `half` on both axes. */
export function worldDots(
  layers: readonly DrawnLayer[],
  view: DotView,
  half: number,
): WorldDot[] {
  const indices = (origin: number, offset: number, step: number) => {
    const first = Math.ceil((offset - half * view.zoom - origin) / step);
    const last = Math.floor((offset + half * view.zoom - origin) / step);
    return Array.from({ length: last - first + 1 }, (_, k) => first + k);
  };
  return layers.flatMap((layer) =>
    indices(layer.originX, view.x, layer.step).flatMap((i) =>
      indices(layer.originY, view.y, layer.step).map((j) => ({
        x: (layer.originX + i * layer.step - view.x) / view.zoom,
        y: (layer.originY + j * layer.step - view.y) / view.zoom,
        opacity: opacityOf(layer.color),
        radius: layer.radius,
      })),
    ),
  );
}
