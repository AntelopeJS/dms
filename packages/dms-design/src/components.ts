import { z } from "zod";
import { ROLES } from "./axes";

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
  layout: ["flush", "floating"],
  active: ["tinted", "solid", "outline"],
  corners: ["rounded", "circle", "square"],
  border: ["thin", "thick", "none"],
  cardShadow: SHADOW_STYLES,
  controlShadow: SHADOW_STYLES,
  barRadius: ["default", ...SETTING_STEPS.radius],
  legendMarker: ["square", "circle"],
  grid: ["solid", "dashed", "none"],
  seriesFill: ["flat", "gradient", "outlined", "hatched"],
  donutThickness: ["regular", "thin", "thick"],
  lineWidth: ["regular", "thin", "thick"],
  labelFont: ["label", "data"],
  backdrop: ["glow", "none", "wash", "aurora"],
  primaryFill: ["solid", "gradient", "glow"],
  translucency: ["opaque", "frosted", "glass"],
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

function atomOf(name: ComponentAtomName): ComponentAtom {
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

const WIDE_ONLY: ReadonlySet<string> = new Set([
  "fill",
  "color",
  "primaryFill",
]);

/** Whether a setting is a named choice, which compiles to variables. */
export function isChoiceKey(key: string): key is ChoiceKey {
  return Object.hasOwn(SETTING_CHOICES, key);
}

function settingValues(
  atom: ComponentAtom,
  key: AtomSettingKey,
): readonly string[] {
  if (key === "fill") return atom.fills;
  if (key === "color") return ROLES;
  if (isChoiceKey(key)) return SETTING_CHOICES[key];
  return SETTING_STEPS[key];
}

const isRole = (name: string): boolean => ROLES.some((role) => role === name);

function isScopeOf(atom: ComponentAtom, scope: string): boolean {
  if (scope === EVERY_INSTANCE) return true;
  if (!atom.scoped) return false;
  const [role = "", fill, ...rest] = scope.split("-");
  if (rest.length > 0 || !isRole(role)) return false;
  return fill === undefined || atom.fills.includes(fill);
}

function atomSchema(name: ComponentAtomName) {
  const atom = atomOf(name);
  const settings = z.strictObject(
    Object.fromEntries(
      atom.keys.map((key) => {
        const values = settingValues(atom, key);
        return [
          key,
          z
            .string()
            .refine((value) => values.includes(value), {
              message: `must be one of ${values.join(", ")}`,
            })
            .optional(),
        ];
      }),
    ),
  );
  return z
    .record(z.string(), settings)
    .superRefine((scopes, context) => {
      for (const [scope, own] of Object.entries(scopes)) {
        if (!isScopeOf(atom, scope))
          context.addIssue({
            code: "custom",
            path: [scope],
            message: atom.scoped
              ? "a scope is *, a color role, or a role and a fill such as primary-solid"
              : "this atom is tuned as a whole: its only scope is *",
          });
        for (const key of Object.keys(own)) {
          if (scope !== EVERY_INSTANCE && WIDE_ONLY.has(key))
            context.addIssue({
              code: "custom",
              path: [scope, key],
              message:
                "the fill, the color role and the primary fill are defaults of the whole atom: set them under *",
            });
        }
      }
    })
    .optional();
}

/** The `components` of `theme.json`: the settings of each atom of the closed list, per scope. */
export const componentsSchema = z.strictObject({
  button: atomSchema("button"),
  badge: atomSchema("badge"),
  input: atomSchema("input"),
  card: atomSchema("card"),
  label: atomSchema("label"),
  sidebar: atomSchema("sidebar"),
  nav: atomSchema("nav"),
  iconWell: atomSchema("iconWell"),
  surface: atomSchema("surface"),
  chart: atomSchema("chart"),
  canvas: atomSchema("canvas"),
});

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

/**
 * The markers every instance of a tuned atom carries, which the settings'
 * rules select: the DMS's `ui` config puts the classes on Nuxt UI atoms, and
 * a DMS atom names its key in `data-dms-atom`. The colour, the square and the
 * leading-icon markers say what a scope or a part matches.
 */
export const ATOM_MARKERS = {
  atom: "dms-atom--",
  variant: "dms-atom-variant--",
  color: "dms-atom-color--",
  square: "dms-atom-square",
  leading: "dms-atom-leading",
  attribute: "data-dms-atom",
} as const;

/** What the settings add under one Nuxt UI `ui` key: the fill and the colour an instance that names none draws. */
export type AtomUi = {
  readonly defaultVariants?: Readonly<Record<string, string>>;
};

/** The `ui` app config the settings compile to, by Nuxt UI key. */
export type ComponentUi = Readonly<Record<string, AtomUi>>;

/**
 * The `ui` app config of the settings: `defaultVariants` for the fill and the
 * colour of the whole atom. The stepped settings need no config: their rules
 * select the markers every instance carries.
 */
export function componentUi(components: ComponentSettings): ComponentUi {
  const ui = new Map<string, AtomUi>();
  for (const name of COMPONENT_ATOM_NAMES) {
    const wide = components[name]?.[EVERY_INSTANCE] ?? {};
    const defaultVariants = new Map<string, string>();
    if (wide.fill !== undefined) defaultVariants.set("variant", wide.fill);
    if (wide.color !== undefined) defaultVariants.set("color", wide.color);
    if (defaultVariants.size > 0)
      ui.set(atomOf(name).ui, {
        defaultVariants: Object.fromEntries(defaultVariants),
      });
  }
  return Object.fromEntries(ui);
}

/** The attribute that keeps an element and its descendants out of the stylesheet's settings: the mockup editor's chrome. */
export const CHROME_ATTRIBUTE = "data-dms-chrome";

/** The attribute of a design surface, which only the surfaces' settings rules reach: the editor's design boards, inside its chrome, and a mockup's page preview, which marks its document with it. The stylesheet's settings stay off a surface. */
export const SURFACE_ATTRIBUTE = "data-dms-design-surface";

/** Where a settings rule applies: the dashboard outside the editor's chrome and the design surfaces, or the design surfaces. */
export type SettingsPlacement = "dashboard" | "surfaces";

const RADIUS_LITERALS = new Map([
  ["none", "0"],
  ["2xl", "calc(var(--ui-radius) * 4)"],
  ["full", "calc(infinity * 1px)"],
]);

/** The CSS length of a step of the radius scale. */
export function radiusValue(step: string): string {
  return RADIUS_LITERALS.get(step) ?? `var(--radius-${step})`;
}

function cornerDeclarations(own: AtomSettings): string[] {
  return own.radius === undefined
    ? []
    : [`border-radius: ${radiusValue(own.radius)}`];
}

function typeDeclarations(own: AtomSettings): string[] {
  const out: string[] = [];
  if (own.case !== undefined) out.push(`text-transform: ${own.case}`);
  if (own.tracking !== undefined)
    out.push(`letter-spacing: var(--tracking-${own.tracking})`);
  if (own.weight !== undefined)
    out.push(`font-weight: var(--font-weight-${own.weight})`);
  return out;
}

function boxDeclarations(own: AtomSettings, leading: boolean): string[] {
  const out: string[] = [];
  if (own.padX !== undefined)
    out.push(
      `${leading ? "padding-inline-end" : "padding-inline"}: calc(var(--spacing) * ${own.padX})`,
    );
  if (own.padY !== undefined)
    out.push(
      "height: auto",
      `padding-block: calc(var(--spacing) * ${own.padY})`,
    );
  if (own.text !== undefined)
    out.push(
      `font-size: var(--text-${own.text})`,
      `line-height: var(--text-${own.text}--line-height)`,
    );
  return out;
}

function startDeclarations(own: AtomSettings): string[] {
  return own.padX === undefined
    ? []
    : [`padding-inline-start: calc(var(--spacing) * ${own.padX})`];
}

/** Every instance of an atom: the class on a Nuxt UI atom's root, or a DMS atom's attribute. */
function atomSelector(name: ComponentAtomName): string {
  const { ui } = atomOf(name);
  return `:is(.${ATOM_MARKERS.atom}${ui}, [${ATOM_MARKERS.attribute}~="${ui}"])`;
}

/** What a scope adds to the atom's selector: a role's colour, or a role's colour and one fill, each narrower one weighing more. */
function scopeSelector(scope: string): string {
  if (scope === EVERY_INSTANCE) return "";
  const [color = "", fill] = scope.split("-");
  const role = `.${ATOM_MARKERS.color}${color}`;
  return fill === undefined
    ? role
    : `${role}.${ATOM_MARKERS.variant}${color}-${fill}`;
}

function placed(selector: string, placement: SettingsPlacement): string {
  return placement === "surfaces"
    ? `[${SURFACE_ATTRIBUTE}] ${selector}`
    : `${selector}:not(:is([${CHROME_ATTRIBUTE}], [${SURFACE_ATTRIBUTE}]) *)`;
}

function scopeRules(
  name: ComponentAtomName,
  scope: string,
  own: AtomSettings,
  placement: SettingsPlacement,
): string[] {
  const atom = atomOf(name);
  const root = `${atomSelector(name)}${scopeSelector(scope)}`;
  const part = atom.part === undefined ? "" : ` ${atom.part}`;
  const labelled = atom.square ? `:not(.${ATOM_MARKERS.square})` : "";
  const parts: [string, string[]][] = [
    [`${root}${part}`, [...cornerDeclarations(own), ...typeDeclarations(own)]],
    [`${root}${labelled}${part}`, boxDeclarations(own, atom.leading)],
    [
      `${root}:not(.${ATOM_MARKERS.leading})${part}`,
      atom.leading ? startDeclarations(own) : [],
    ],
  ];
  return parts.flatMap(([selector, declarations]) =>
    declarations.length === 0
      ? []
      : [`  ${placed(selector, placement)} { ${declarations.join("; ")}; }`],
  );
}

/**
 * The CSS of the settings, in the utilities layer, selecting the markers
 * every instance carries: the dashboard's outside the editor's chrome and
 * the design surfaces, or the design surfaces', which draw what the editor
 * edits (a draft among them) and a mockup's page preview. A scope's markers
 * weigh more than Nuxt UI's own size classes, and a narrower scope more than
 * a wider one. Empty without stepped settings.
 */
export function componentCss(
  components: ComponentSettings,
  placement: SettingsPlacement = "dashboard",
): string {
  const rules = COMPONENT_ATOM_NAMES.flatMap((name) =>
    Object.entries(components[name] ?? {}).flatMap(([scope, own]) =>
      scopeRules(name, scope, own, placement),
    ),
  );
  return rules.length > 0 ? `@layer utilities {\n${rules.join("\n")}\n}\n` : "";
}
