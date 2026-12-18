export {
  DESIGN_IMAGE_VARIABLES,
  DESIGN_VARIABLES,
} from "./design-variables.mjs";

/**
 * @typedef {readonly [name: string, value: number]} Step
 * @typedef {{ inset: boolean, x: number, y: number, blur: number, spread: number }} ShadowLayer One layer of a shadow step, in px.
 */

const REM = 16;

const UI_RADIUS = (0.5 * REM) / 1.5;

export const REM_PX = REM;

/** The px of one spacing step, which Tailwind v4 scales by any multiple of 0.25. */
export const SPACING_UNIT_PX = 4;

/** @type {readonly Step[]} */
export const TEXT_STEPS_BY_USE = [
  ["text-xs", 12],
  ["text-sm", 14],
  ["text-md", 13],
  ["text-2xs", 11],
  ["text-3xs", 10],
  ["text-lg", 18],
  ["text-xl", 20],
  ["text-base", 16],
  ["text-2xl", 24],
  ["text-3xl", 30],
  ["text-4xl", 36],
  ["text-5xl", 48],
  ["text-6xl", 60],
  ["text-7xl", 72],
  ["text-8xl", 96],
  ["text-9xl", 128],
];

export const SMALLEST_TEXT = 9.5;

/** @type {readonly Step[]} */
export const WEIGHT_STEPS_BY_USE = [
  ["font-semibold", 600],
  ["font-medium", 500],
  ["font-normal", 400],
];

/** @type {readonly Step[]} */
export const LEADING_STEPS = [
  ["leading-none", 1],
  ["leading-tight", 1.25],
  ["leading-snug", 1.375],
  ["leading-normal", 1.5],
  ["leading-relaxed", 1.625],
  ["leading-loose", 2],
];

/** @type {readonly Step[]} */
export const TRACKING_STEPS = [
  ["tracking-tighter", -0.05],
  ["tracking-tight", -0.025],
  ["tracking-normal", 0],
  ["tracking-wide", 0.025],
  ["tracking-wider", 0.05],
  ["tracking-widest", 0.1],
];

/**
 * Nuxt UI's radius steps at the DMS's `--ui-radius`.
 *
 * @type {readonly Step[]}
 */
export const RADIUS_STEPS_BY_USE = [
  ["md", UI_RADIUS * 1.5],
  ["lg", UI_RADIUS * 2],
  ["xl", UI_RADIUS * 3],
  ["sm", UI_RADIUS],
  ["2xl", UI_RADIUS * 4],
  ["xs", UI_RADIUS * 0.5],
  ["3xl", UI_RADIUS * 6],
];

export const FULL_RADIUS = 9999;

/** @type {Readonly<Record<string, string>>} */
export const CONTROL_ATOMS = {
  a: "ULink",
  button: "UButton",
  details: "UCollapsible",
  dialog: "UModal",
  hr: "USeparator",
  input: "UInput",
  kbd: "UKbd",
  label: "UFormField",
  progress: "UProgress",
  select: "USelect",
  table: "UTable",
  textarea: "UTextarea",
};

/** @type {Readonly<Record<string, string>>} */
export const INPUT_ATOMS = {
  button: "UButton",
  checkbox: "UCheckbox",
  color: "UColorPicker",
  file: "UFileUpload",
  number: "UInputNumber",
  radio: "URadioGroup",
  range: "USlider",
  reset: "UButton",
  submit: "UButton",
};

/**
 * The DMS atoms whose implementation needs a raw control, by atom key. The
 * raw element marks itself with a static `data-dms-atom="<key>"`, and
 * `no-raw-control` accepts it when the atom registers that control: `button`,
 * `label` or `input:<type>`.
 *
 * @type {Readonly<Record<string, { component: string, controls: readonly string[] }>>}
 */
export const ATOM_CONTROLS = {
  rowButton: { component: "DmsRowButton", controls: ["button"] },
  dropZone: { component: "DmsDropZone", controls: ["label", "input:file"] },
  radioRow: { component: "DmsRadioRow", controls: ["label", "input:radio"] },
  fieldRow: { component: "DmsFieldRow", controls: ["label"] },
  gridTable: { component: "DmsGridTable", controls: ["table"] },
};

/** @type {Readonly<Record<string, string>>} */
export const ROLE_OF_PALETTE = {
  dms: "primary",
  red: "error",
  rose: "error",
  orange: "warning",
  amber: "warning",
  yellow: "warning",
  lime: "success",
  green: "success",
  emerald: "success",
  teal: "success",
  cyan: "info",
  sky: "info",
  blue: "info",
  indigo: "secondary",
  violet: "secondary",
  purple: "secondary",
  fuchsia: "secondary",
  pink: "secondary",
  slate: "neutral",
  gray: "neutral",
  zinc: "neutral",
  neutral: "neutral",
  stone: "neutral",
  mauve: "neutral",
  olive: "neutral",
  mist: "neutral",
  taupe: "neutral",
};

/** @type {Readonly<Record<string, readonly string[]>>} */
export const THEME_TOKENS = {
  bg: ["default", "muted", "elevated", "accented", "inverted"],
  text: ["dimmed", "muted", "toned", "default", "highlighted", "inverted"],
  border: ["default", "muted", "accented", "inverted"],
  divide: ["default", "muted", "accented", "inverted"],
  ring: ["default", "muted", "accented", "inverted"],
  "ring-offset": ["default", "muted", "accented", "inverted"],
  outline: ["default", "inverted"],
};

/** @type {Readonly<Record<string, Readonly<Record<string, string>>>>} */
export const WHITE_AND_BLACK_TOKENS = {
  bg: { white: "default", black: "inverted" },
  text: { white: "inverted", black: "highlighted" },
};

/**
 * The halo steps of the DMS default, by ascending width in pixels. A step
 * names both its class and its variable, `--shadow-halo` for the class
 * `shadow-halo`.
 *
 * @type {readonly { name: string, width: number }[]}
 */
export const HALO_STEPS = [
  { name: "shadow-halo-sm", width: 3 },
  { name: "shadow-halo", width: 4 },
  { name: "shadow-halo-lg", width: 6 },
  { name: "shadow-halo-xl", width: 8 },
];

/**
 * The light geometry of the DMS default's `shadow.*` tokens, which an e-mail
 * writes out because it has no variable to point at. A step is its layers,
 * outermost first; the colours are left out.
 *
 * @type {Readonly<Record<string, readonly ShadowLayer[]>>}
 */
export const EMAIL_SHADOW_STEPS = {
  xs: [{ inset: false, x: 0, y: 1, blur: 0, spread: 0 }],
  sm: [{ inset: false, x: 0, y: 1, blur: 2, spread: 0 }],
  md: [
    { inset: false, x: 0, y: 1, blur: 2, spread: 0 },
    { inset: false, x: 0, y: 4, blur: 12, spread: 0 },
  ],
  lg: [
    { inset: false, x: 0, y: 1, blur: 2, spread: 0 },
    { inset: false, x: 0, y: 12, blur: 32, spread: 0 },
  ],
  xl: [
    { inset: false, x: 0, y: 1, blur: 2, spread: 0 },
    { inset: false, x: 0, y: 24, blur: 64, spread: 0 },
  ],
  edge: [{ inset: false, x: 2, y: 0, blur: 0, spread: 0 }],
  "edge-end": [{ inset: false, x: -2, y: 0, blur: 0, spread: 0 }],
};

/** @type {Readonly<Record<string, readonly string[]>>} */
export const SHADOW_STEPS = {
  shadow: [
    "shadow-xs",
    "shadow-sm",
    "shadow-md",
    "shadow-lg",
    "shadow-halo-sm",
    "shadow-halo",
    "shadow-halo-lg",
    "shadow-halo-xl",
    "shadow-glow",
    "shadow-edge",
    "shadow-edge-end",
    "shadow-(--dms-shadow-card)",
    "shadow-(--dms-shadow-pop)",
    "shadow-(--dms-card-shadow)",
    "shadow-(--dms-control-shadow)",
    "shadow-(--dms-control-shadow-flat)",
    "shadow-(--dms-control-shadow-tile)",
  ],
  "inset-shadow": ["inset-shadow-2xs", "inset-shadow-xs", "inset-shadow-sm"],
  "drop-shadow": [
    "drop-shadow-xs",
    "drop-shadow-sm",
    "drop-shadow-md",
    "drop-shadow-lg",
  ],
  "text-shadow": [
    "text-shadow-2xs",
    "text-shadow-xs",
    "text-shadow-sm",
    "text-shadow-md",
    "text-shadow-lg",
  ],
};

/**
 * The CSS Color 4 named colours, in lower case. `transparent`, `currentcolor`
 * and the CSS-wide keywords are not colours to hard-code, so they are absent.
 *
 * @type {readonly string[]}
 */
export const NAMED_COLOURS = [
  "aliceblue",
  "antiquewhite",
  "aqua",
  "aquamarine",
  "azure",
  "beige",
  "bisque",
  "black",
  "blanchedalmond",
  "blue",
  "blueviolet",
  "brown",
  "burlywood",
  "cadetblue",
  "chartreuse",
  "chocolate",
  "coral",
  "cornflowerblue",
  "cornsilk",
  "crimson",
  "cyan",
  "darkblue",
  "darkcyan",
  "darkgoldenrod",
  "darkgray",
  "darkgreen",
  "darkgrey",
  "darkkhaki",
  "darkmagenta",
  "darkolivegreen",
  "darkorange",
  "darkorchid",
  "darkred",
  "darksalmon",
  "darkseagreen",
  "darkslateblue",
  "darkslategray",
  "darkslategrey",
  "darkturquoise",
  "darkviolet",
  "deeppink",
  "deepskyblue",
  "dimgray",
  "dimgrey",
  "dodgerblue",
  "firebrick",
  "floralwhite",
  "forestgreen",
  "fuchsia",
  "gainsboro",
  "ghostwhite",
  "gold",
  "goldenrod",
  "gray",
  "green",
  "greenyellow",
  "grey",
  "honeydew",
  "hotpink",
  "indianred",
  "indigo",
  "ivory",
  "khaki",
  "lavender",
  "lavenderblush",
  "lawngreen",
  "lemonchiffon",
  "lightblue",
  "lightcoral",
  "lightcyan",
  "lightgoldenrodyellow",
  "lightgray",
  "lightgreen",
  "lightgrey",
  "lightpink",
  "lightsalmon",
  "lightseagreen",
  "lightskyblue",
  "lightslategray",
  "lightslategrey",
  "lightsteelblue",
  "lightyellow",
  "lime",
  "limegreen",
  "linen",
  "magenta",
  "maroon",
  "mediumaquamarine",
  "mediumblue",
  "mediumorchid",
  "mediumpurple",
  "mediumseagreen",
  "mediumslateblue",
  "mediumspringgreen",
  "mediumturquoise",
  "mediumvioletred",
  "midnightblue",
  "mintcream",
  "mistyrose",
  "moccasin",
  "navajowhite",
  "navy",
  "oldlace",
  "olive",
  "olivedrab",
  "orange",
  "orangered",
  "orchid",
  "palegoldenrod",
  "palegreen",
  "paleturquoise",
  "palevioletred",
  "papayawhip",
  "peachpuff",
  "peru",
  "pink",
  "plum",
  "powderblue",
  "purple",
  "rebeccapurple",
  "red",
  "rosybrown",
  "royalblue",
  "saddlebrown",
  "salmon",
  "sandybrown",
  "seagreen",
  "seashell",
  "sienna",
  "silver",
  "skyblue",
  "slateblue",
  "slategray",
  "slategrey",
  "snow",
  "springgreen",
  "steelblue",
  "tan",
  "teal",
  "thistle",
  "tomato",
  "turquoise",
  "violet",
  "wheat",
  "white",
  "whitesmoke",
  "yellow",
  "yellowgreen",
];
