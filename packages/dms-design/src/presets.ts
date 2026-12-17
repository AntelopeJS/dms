import { join } from "node:path";

/** The design systems the DMS ships as starting points, in the order the Design system panel offers them. */
export const DESIGN_PRESETS = [
  "clean",
  "editorial",
  "brutalist",
  "pastel",
  "terminal",
] as const;

/** A design system the DMS ships as a starting point. */
export type DesignPreset = (typeof DESIGN_PRESETS)[number];

/**
 * The folder of `preset` in this package: a design folder in the layout the
 * builder writes, `theme.json` and the resolver over `base`, `light` and
 * `dark` token files, which holds only its differences from the DMS default.
 */
export function designPresetDirectory(preset: DesignPreset): string {
  return join(__dirname, "..", "presets", preset);
}
