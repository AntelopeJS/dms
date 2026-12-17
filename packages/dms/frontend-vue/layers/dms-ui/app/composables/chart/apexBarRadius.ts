import {
  isNull,
  isNumber,
  isObject,
} from "../../../../dms-core/app/utils/type-check";
import type { RawOptionSection } from "../../build/composables/chart/apexRawOptions";

const HALF = 2;
/** A drawn radius this close to the one a bar can bear is left alone, so a redraw converges. */
const RADIUS_TOLERANCE_PX = 0.5;

function sectionOf(
  owner: RawOptionSection | undefined,
  key: string,
): RawOptionSection | undefined {
  const section = owner && Object.hasOwn(owner, key) ? owner[key] : undefined;
  return isObject(section) && !isNull(section) ? section : undefined;
}

/** The corner radius of the bars an options tree asks for, undefined when it asks for none. */
export function requestedBarRadius(
  options: RawOptionSection,
): number | undefined {
  const bar = sectionOf(sectionOf(options, "plotOptions"), "bar");
  const radius = bar?.borderRadius;
  return isNumber(radius) ? radius : undefined;
}

/**
 * The radius a bar of `barSize` px can bear. Apex does not clamp it: a 12 px
 * radius on a 19 px column already bends it, and a pill radius draws broken
 * paths. Half the bar is the rounding of a pill.
 */
export function bearableBarRadius(requested: number, barSize: number): number {
  if (!Number.isFinite(barSize) || barSize <= 0) return requested;
  return Math.min(requested, barSize / HALF);
}

/**
 * The radius to redraw the bars with once Apex has laid them out, or
 * undefined when the radius drawn is already within half a pixel of what a
 * bar can bear.
 */
export function barRadiusToRedraw(
  requested: number,
  drawn: number,
  barSize: number,
): number | undefined {
  const bearable = bearableBarRadius(requested, barSize);
  return Math.abs(bearable - drawn) > RADIUS_TOLERANCE_PX
    ? bearable
    : undefined;
}

/**
 * `options` with the bar radius cut to what a bar of `barSize` px bears, or
 * as they are when they ask for no radius or the bar's size is not known yet.
 */
export function withBearableBarRadius(
  options: RawOptionSection,
  barSize: number | undefined,
): RawOptionSection {
  const requested = requestedBarRadius(options);
  const plotOptions = sectionOf(options, "plotOptions");
  const bar = sectionOf(plotOptions, "bar");
  if (
    requested === undefined ||
    barSize === undefined ||
    !plotOptions ||
    !bar
  ) {
    return options;
  }
  return {
    ...options,
    plotOptions: {
      ...plotOptions,
      bar: { ...bar, borderRadius: bearableBarRadius(requested, barSize) },
    },
  };
}
