/**
 * The steps each stepped setting takes: Tailwind spacing steps, which follow
 * the density (`--spacing`), Tailwind's text scale, and the radius scale,
 * which follows `--ui-radius`.
 */
export const SETTING_STEPS = {
  padX: ["1", "1.5", "2", "2.5", "3", "3.5", "4", "5", "6", "8"],
  padY: ["0", "0.5", "1", "1.5", "2", "2.5", "3", "4"],
  text: ["xs", "sm", "base", "lg", "xl"],
  radius: ["none", "xs", "sm", "md", "lg", "xl", "2xl", "full"],
  case: ["none", "uppercase", "lowercase", "capitalize"],
  tracking: ["tighter", "tight", "normal", "wide", "wider", "widest"],
  weight: ["normal", "medium", "semibold"],
} as const;

/** A setting on a step: the inline and block padding, the text size, the corner radius, and the case, letter spacing and weight of a label. */
export type SteppedKey = keyof typeof SETTING_STEPS;

const SHADOW_STYLES = ["soft", "none", "hard", "diffuse", "glow"] as const;

/** A style of the shadow of cards and controls: `soft` is the DMS default look. */
export type ShadowStyle = (typeof SHADOW_STYLES)[number];

/**
 * The named choices of the atoms that compile to variables, not to rules. The
 * first value of each list is the default, the look the dashboard has without
 * the setting.
 */
export const SETTING_CHOICES = {
  /** How the sidebar sits in the window: `flush` with it, or as a `floating` panel. */
  layout: ["flush", "floating"],
  /** The style of the active menu item, in a page's menus, the sidebar and the horizontal bar. */
  active: ["tinted", "solid", "outline"],
  /** The corners of the icon wells. */
  corners: ["rounded", "circle", "square"],
  /** The width of a card's border. */
  border: ["thin", "thick", "none"],
  cardShadow: SHADOW_STYLES,
  /** The shadow of buttons, fields and the active tab. */
  controlShadow: SHADOW_STYLES,
  /** The corner of the bars; `default` is 4 px whatever `ui.radius` is. */
  barRadius: ["default", ...SETTING_STEPS.radius],
  legendMarker: ["square", "circle"],
  grid: ["solid", "dashed", "none"],
  /** How bars and donut slices are filled. */
  seriesFill: ["flat", "gradient", "outlined", "hatched"],
  donutThickness: ["regular", "thin", "thick"],
  /** The width of the lines, of the comparison line and of the sparkline. */
  lineWidth: ["regular", "thin", "thick"],
  /** The font of the axes and of the data labels: `font.label` or `font.data`. */
  labelFont: ["label", "data"],
  /** The layer drawn behind the pages. `wash` and `aurora` draw the tokens `dms.canvas.gradient-1` and `dms.canvas.gradient-2`. */
  backdrop: ["glow", "none", "wash", "aurora"],
  /** The fill of the primary solid button. `gradient` draws the token `dms.accent-gradient` over it, and `glow` adds the accent glow. */
  primaryFill: ["solid", "gradient", "glow"],
  /** How much of its color a card, the sidebar, the header or a menu keeps over what is behind it. */
  translucency: ["opaque", "frosted", "glass"],
  /** The backdrop blur of the surfaces `translucency` applies to. */
  blur: ["none", "sm", "md", "lg", "xl"],
} as const;

/** A setting on a named choice: the layout of the sidebar, the style of the active menu item, the corners of the icon wells, the border and shadows of cards and controls, the seven settings of the chart, the backdrop of the canvas, the fill of the primary button, and the translucency and the backdrop blur of the surfaces. */
export type ChoiceKey = keyof typeof SETTING_CHOICES;

/** A setting of an atom: a step, a named choice, or a default of the whole atom (its fill and its color role). */
export type AtomSettingKey = SteppedKey | ChoiceKey | "fill" | "color";

const BOX_KEYS: readonly SteppedKey[] = ["padX", "padY", "text", "radius"];

/** The atoms of the closed list (D14), in the order the editor shows them. */
export const COMPONENT_ATOM_NAMES = [
  "button",
  "badge",
  "input",
  "card",
  "label",
  "sidebar",
  "nav",
  "iconWell",
  "surface",
  "chart",
  "canvas",
] as const;

/** An atom a design system tunes. */
export type ComponentAtomName = (typeof COMPONENT_ATOM_NAMES)[number];

/** How an atom of the closed list compiles. */
export interface ComponentAtom {
  /** The Nuxt UI `ui` app config key the settings compile to; for a DMS atom, the name its marker carries. */
  readonly ui: string;
  /** The slot of the atom the setting classes go on. */
  readonly slot: string;
  /** The settings this atom takes. */
  readonly keys: readonly AtomSettingKey[];
  /** The fills an instance picks with `variant`, when the atom has them. */
  readonly fills: readonly string[];
  /** Whether a setting can be set for one color role or one variant, besides the whole atom. */
  readonly scoped: boolean;
  /** Whether icon-only instances (`square`) keep their size, taking the corner only. */
  readonly square: boolean;
  /** Whether an icon at the start (`leading`) holds its room in the inline padding. */
  readonly leading: boolean;
  /** The part of the instance the settings style, under its root, when it is not the root: a field's `<input>`. */
  readonly part?: string;
}

/**
 * The closed list of atoms a design system tunes, each compiled to its Nuxt
 * UI `ui` key: the stepped settings per scope, and the fill and color role as
 * `defaultVariants` of the whole atom. The `sidebar`, the `nav`, the `iconWell`,
 * the `surface`, the `chart` and the `canvas` take named choices of the whole
 * atom, which compile to variables and to no rule, as does the `button`'s
 * `primaryFill`.
 */
export const COMPONENT_ATOMS: ReadonlyMap<ComponentAtomName, ComponentAtom> =
  new Map<ComponentAtomName, ComponentAtom>([
    [
      "button",
      {
        ui: "button",
        slot: "base",
        keys: [...BOX_KEYS, "fill", "color", "primaryFill"],
        fills: ["solid", "outline", "soft", "subtle", "ghost", "link"],
        scoped: true,
        square: true,
        leading: false,
      },
    ],
    [
      "badge",
      {
        ui: "badge",
        slot: "base",
        keys: [...BOX_KEYS, "fill", "color"],
        fills: ["solid", "outline", "soft", "subtle"],
        scoped: true,
        square: true,
        leading: false,
      },
    ],
    [
      "input",
      {
        ui: "input",
        slot: "base",
        keys: [...BOX_KEYS, "fill"],
        fills: ["outline", "soft", "subtle", "ghost", "none"],
        scoped: false,
        square: false,
        leading: true,
        part: '[data-slot="base"]',
      },
    ],
    [
      "card",
      {
        ui: "card",
        slot: "root",
        keys: ["radius"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "label",
      {
        ui: "label",
        slot: "base",
        keys: ["case", "tracking", "weight"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "sidebar",
      {
        ui: "sidebar",
        slot: "root",
        keys: ["layout"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "nav",
      {
        ui: "nav",
        slot: "root",
        keys: ["active"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "iconWell",
      {
        ui: "icon-well",
        slot: "root",
        keys: ["corners"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "surface",
      {
        ui: "surface",
        slot: "root",
        keys: ["border", "cardShadow", "controlShadow", "translucency", "blur"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "chart",
      {
        ui: "chart",
        slot: "root",
        keys: [
          "barRadius",
          "legendMarker",
          "grid",
          "seriesFill",
          "donutThickness",
          "lineWidth",
          "labelFont",
        ],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
    [
      "canvas",
      {
        ui: "canvas",
        slot: "root",
        keys: ["backdrop"],
        fills: [],
        scoped: false,
        square: false,
        leading: false,
      },
    ],
  ]);

/** The atom of the closed list named `name`. */
export function atomOf(name: ComponentAtomName): ComponentAtom {
  const atom = COMPONENT_ATOMS.get(name);
  if (atom === undefined)
    throw new Error(`${name} is not an atom of the closed list`);
  return atom;
}

/** The scope that reaches every instance of an atom. */
export const EVERY_INSTANCE = "*";

/** The settings set at one scope. */
export type AtomSettings = Partial<Record<AtomSettingKey, string>>;

/**
 * What `theme.json` sets per atom: for each scope, the whole atom (`*`), one
 * color role (`primary`) or one variant (`primary-solid`), its settings.
 */
export type ComponentSettings = Partial<
  Record<ComponentAtomName, Readonly<Record<string, AtomSettings>>>
>;

/** Whether a setting is a named choice, which compiles to variables. */
export function isChoiceKey(key: string): key is ChoiceKey {
  return Object.hasOwn(SETTING_CHOICES, key);
}

/** The settings of design systems laid one over the other: a later one wins per atom, scope and setting. */
export function mergeComponents(
  layers: readonly (ComponentSettings | undefined)[],
): ComponentSettings {
  const merged: ComponentSettings = {};
  for (const name of COMPONENT_ATOM_NAMES) {
    const scopes = new Map<string, AtomSettings>();
    for (const layer of layers) {
      for (const [scope, own] of Object.entries(layer?.[name] ?? {})) {
        scopes.set(scope, { ...scopes.get(scope), ...own });
      }
    }
    if (scopes.size > 0) merged[name] = Object.fromEntries(scopes);
  }
  return merged;
}
