import { AXES, type Axis, type AxisCondition } from "./axes";
import type { ColorMode } from "./envelope";

/**
 * Why the contexts a resolver modifier declares are not the ones the DMS
 * accepts, or undefined when they are. Every modifier declares exactly its
 * contexts, except `theme` under a design system whose `theme.json` lists one
 * color mode: it declares that mode alone, or light and dark.
 */
export function contextsRefusal(
  axis: Axis,
  expected: readonly AxisCondition[],
  declared: readonly string[],
  colorModes: readonly ColorMode[],
): string | undefined {
  const contexts = expected.map(({ context }) => context);
  const both = contexts.join(" and ");
  const exactly =
    declared.length === contexts.length &&
    contexts.every((context) => declared.includes(context));
  if (exactly) return undefined;
  if (axis !== "theme" || colorModes.length === AXES.theme.length) {
    return `must be exactly ${both}`;
  }
  const known = declared.every((context) =>
    contexts.some((known) => known === context),
  );
  if (known && colorModes.every((mode) => declared.includes(mode))) {
    return undefined;
  }
  return `must be ${colorModes.join(" and ")}, the mode theme.json supports, or ${both}`;
}
