/**
 * A colour of the design system. A chart draws `accent` as `primary` and
 * `neutral` in the text colour.
 */
export type ColorName =
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "neutral"
  | "accent";

/** Available steps in the existing Nuxt UI color scales. */
export type ChartColorShade =
  | 50
  | 100
  | 200
  | 300
  | 400
  | 500
  | 600
  | 700
  | 800
  | 900
  | 950;

/** A semantic Nuxt UI scale and shade; accent aliases primary. */
export type ChartColorToken = `${ColorName}-${ChartColorShade}`;

/** A globally defined CSS custom property, bare or wrapped in var(). */
export type ChartCssColor = `--${string}` | `var(--${string})`;

/**
 * A colour name, a shade, a global CSS variable, or a hex, `rgb()` or `hsl()`
 * colour.
 */
export type ChartColorValue =
  | ColorName
  | ChartColorToken
  | ChartCssColor
  | `#${string}`
  | `rgb${string}`
  | `hsl${string}`;

/**
 * One colour draws every series; the series take the colours of a list in
 * order, starting over when it runs out.
 */
export type ChartColor = ChartColorValue | ChartColorValue[];
