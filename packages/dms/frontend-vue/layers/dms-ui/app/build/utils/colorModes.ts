import type { ColorMode } from "@antelopejs/dms-design";

/**
 * The mode a design system fixes: the one mode it supports. A system that
 * supports both leaves the user's choice free, and answers undefined.
 */
export function onlyColorMode(
  modes: readonly ColorMode[],
): ColorMode | undefined {
  return modes.length === 1 ? modes[0] : undefined;
}
