/** A step of a scale: its class or name, and its value in px or unitless. */
export type Step = readonly [name: string, value: number];

/** The px of one rem at the default interface density. */
export declare const REM_PX: number;
/** The px of one spacing step; Tailwind v4 scales it by any multiple of 0.25. */
export declare const SPACING_UNIT_PX: number;
/** The text steps, most used first, which breaks ties between two steps. */
export declare const TEXT_STEPS_BY_USE: readonly Step[];
/** A text size under this many px is off the type scale: no step is close to it, and the lint names the smallest one. */
export declare const SMALLEST_TEXT: number;
/** The font weight steps, most used first. */
export declare const WEIGHT_STEPS_BY_USE: readonly Step[];
/** The unitless line height steps. */
export declare const LEADING_STEPS: readonly Step[];
/** The letter spacing steps, in em. */
export declare const TRACKING_STEPS: readonly Step[];
/** Nuxt UI's radius steps in px at the DMS's `--ui-radius`, most used first. */
export declare const RADIUS_STEPS_BY_USE: readonly Step[];
/** A radius of at least this many px reads as `rounded-full`. */
export declare const FULL_RADIUS: number;
/** The atom that replaces each raw HTML control. */
export declare const CONTROL_ATOMS: Readonly<Record<string, string>>;
/** The atom that replaces each `<input>` type. */
export declare const INPUT_ATOMS: Readonly<Record<string, string>>;
/** A DMS atom whose implementation needs a raw control: its component, and the controls (`button`, `label`, `input:<type>`) it marks with `data-dms-atom`. */
export interface AtomControls {
  component: string;
  controls: readonly string[];
}
/** The DMS atoms whose implementation needs a raw control, by atom key. */
export declare const ATOM_CONTROLS: Readonly<Record<string, AtomControls>>;
/** The theme role each Tailwind palette's shades become. */
export declare const ROLE_OF_PALETTE: Readonly<Record<string, string>>;
/** The theme tokens of each colour utility. */
export declare const THEME_TOKENS: Readonly<Record<string, readonly string[]>>;
/** The theme token that replaces white and black in each utility. */
export declare const WHITE_AND_BLACK_TOKENS: Readonly<
  Record<string, Readonly<Record<string, string>>>
>;
/** The halo steps of the DMS default, by ascending width in px; each names its class and its variable. */
export declare const HALO_STEPS: readonly { name: string; width: number }[];
/** The shadow classes each shadow utility accepts. */
export declare const SHADOW_STEPS: Readonly<Record<string, readonly string[]>>;
/** One layer of a shadow step, in px. */
export interface ShadowLayer {
  inset: boolean;
  x: number;
  y: number;
  blur: number;
  spread: number;
}
/** The light geometry of the DMS default's shadow steps, by name, which an e-mail writes out; each step is its layers and the colours are left out. */
export declare const EMAIL_SHADOW_STEPS: Readonly<
  Record<string, readonly ShadowLayer[]>
>;
/** The CSS Color 4 named colours in lower case; `transparent`, `currentcolor` and the CSS-wide keywords are not colours to hard-code. */
export declare const NAMED_COLOURS: readonly string[];
/** The CSS variables of the compiled DMS default design, of Tailwind's theme and of Nuxt UI, and the `--tw-*` prefix; a trailing `*` matches a prefix. */
export declare const DESIGN_VARIABLES: readonly string[];
export declare const DESIGN_IMAGE_VARIABLES: readonly string[];
