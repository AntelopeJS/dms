import {
  isNull,
  isNumber,
  isObject,
} from "../../../../dms-core/app/utils/type-check";
import type { RawOptionSection } from "../../build/composables/chart/apexRawOptions";

const HALF = 2;
/** A drawn radius this close to the one a shape can bear is left alone, so a redraw converges. */
const RADIUS_TOLERANCE_PX = 0.5;

/** The chart types whose shapes have a corner radius the design system sets: bars and heatmap cells. */
export type RoundedKind = "bar" | "heatmap";

const RADIUS_KEYS: Readonly<Record<RoundedKind, string>> = {
  bar: "borderRadius",
  heatmap: "radius",
};

/** What of Apex's live state the radius fit reads and writes. */
export interface RadiusFitState {
  globals: {
    /** Laid-out size of one column, in px. */
    barWidth?: number;
    /** Laid-out size of one horizontal bar, in px. */
    barHeight?: number;
    gridWidth?: number;
    gridHeight?: number;
    dataPoints?: number;
    series?: readonly unknown[];
  };
  config: {
    plotOptions: {
      bar: { horizontal?: boolean; borderRadius?: number };
      heatmap: { radius?: number };
    };
  };
}

/** The corner the shapes Apex laid out are drawn with. */
export interface LiveCorner {
  /** The side, in px, of the shape that its radius is cut to half of. */
  size: number;
  /** The radius Apex drew them with. */
  drawn: number;
  /** Sets the radius on Apex's live configuration. */
  set: (radius: number) => void;
}

export function roundedKindOf(apexType: string): RoundedKind | undefined {
  if (apexType === "bar") return "bar";
  return apexType === "heatmap" ? "heatmap" : undefined;
}

function sectionOf(
  owner: RawOptionSection | undefined,
  key: string,
): RawOptionSection | undefined {
  const section = owner && Object.hasOwn(owner, key) ? owner[key] : undefined;
  return isObject(section) && !isNull(section) ? section : undefined;
}

/** The corner radius of the `kind` shapes an options tree asks for, undefined when it asks for none. */
export function requestedRadius(
  options: RawOptionSection,
  kind: RoundedKind,
): number | undefined {
  const rounded = sectionOf(sectionOf(options, "plotOptions"), kind);
  const radius = rounded?.[RADIUS_KEYS[kind]];
  return isNumber(radius) ? radius : undefined;
}

function isLength(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

/** The size of a bar, whichever way the bars run, or undefined while Apex has not laid them out. */
export function barSizeOf(
  horizontal: boolean | undefined,
  barWidth: number | undefined,
  barHeight: number | undefined,
): number | undefined {
  const size = horizontal ? barHeight : barWidth;
  return isLength(size) ? size : undefined;
}

/**
 * The shorter side of a heatmap cell, or undefined while Apex has not laid
 * the grid out. Apex draws a cell `gridWidth / dataPoints` wide and
 * `gridHeight / series` tall and gives its two corner radii the one value,
 * which SVG clamps on each axis alone: a radius past the shorter half makes
 * an ellipse.
 */
export function heatmapCellSize(
  gridWidth: number | undefined,
  gridHeight: number | undefined,
  dataPoints: number | undefined,
  seriesCount: number | undefined,
): number | undefined {
  if (
    !isLength(gridWidth) ||
    !isLength(gridHeight) ||
    !isLength(dataPoints) ||
    !isLength(seriesCount)
  ) {
    return undefined;
  }
  return Math.min(gridWidth / dataPoints, gridHeight / seriesCount);
}

/**
 * The radius a shape of `size` px can bear. Apex does not clamp it: a 12 px
 * radius on a 19 px column already bends it, and a pill radius draws broken
 * paths. Half the shape is the rounding of a pill.
 */
export function bearableBarRadius(requested: number, size: number): number {
  if (!Number.isFinite(size) || size <= 0) return requested;
  return Math.min(requested, size / HALF);
}

/**
 * The radius to redraw the shapes with once Apex has laid them out, or
 * undefined when the radius drawn is already within half a pixel of what a
 * shape can bear.
 */
export function barRadiusToRedraw(
  requested: number,
  drawn: number,
  size: number,
): number | undefined {
  const bearable = bearableBarRadius(requested, size);
  return Math.abs(bearable - drawn) > RADIUS_TOLERANCE_PX
    ? bearable
    : undefined;
}

/**
 * The corner of the `kind` shapes in Apex's live state, or undefined while
 * it has not laid them out.
 */
export function liveCorner(
  kind: RoundedKind,
  state: RadiusFitState,
): LiveCorner | undefined {
  const { globals, config } = state;
  if (kind === "heatmap") {
    const heatmap = config.plotOptions.heatmap;
    const size = heatmapCellSize(
      globals.gridWidth,
      globals.gridHeight,
      globals.dataPoints,
      globals.series?.length,
    );
    if (size === undefined) return undefined;
    return {
      size,
      drawn: heatmap.radius ?? 0,
      set: (radius) => {
        heatmap.radius = radius;
      },
    };
  }
  const bar = config.plotOptions.bar;
  const size = barSizeOf(bar.horizontal, globals.barWidth, globals.barHeight);
  if (size === undefined) return undefined;
  return {
    size,
    drawn: bar.borderRadius ?? 0,
    set: (radius) => {
      bar.borderRadius = radius;
    },
  };
}

/**
 * `options` with the `kind` radius cut to what a shape of `size` px bears, or
 * as they are when they ask for no radius or the shape's size is not known yet.
 */
export function withBearableRadius(
  options: RawOptionSection,
  kind: RoundedKind | undefined,
  size: number | undefined,
): RawOptionSection {
  if (kind === undefined || size === undefined) return options;
  const requested = requestedRadius(options, kind);
  const plotOptions = sectionOf(options, "plotOptions");
  const rounded = sectionOf(plotOptions, kind);
  if (requested === undefined || !plotOptions || !rounded) return options;
  return {
    ...options,
    plotOptions: {
      ...plotOptions,
      [kind]: {
        ...rounded,
        [RADIUS_KEYS[kind]]: bearableBarRadius(requested, size),
      },
    },
  };
}
