import { AXES, type Axis, type AxisCondition } from "./axes";
import type { ColorMode } from "./envelope";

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
