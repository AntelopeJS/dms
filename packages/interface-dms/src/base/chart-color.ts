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

export type ChartColorValue =
  | ColorName
  | ChartColorToken
  | ChartCssColor
  | `#${string}`
  | `rgb${string}`
  | `hsl${string}`;

export type ChartColor = ChartColorValue | ChartColorValue[];
