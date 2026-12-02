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
} as const;

/** A setting on a step: the inline and block padding, the text size and the corner radius. */
export type SteppedKey = keyof typeof SETTING_STEPS;

/** A setting of an atom: a step, or a default of the whole atom (its fill and its color role). */
export type AtomSettingKey = SteppedKey | "fill" | "color";

const STEPPED_KEYS: readonly SteppedKey[] = ["padX", "padY", "text", "radius"];

const BOX_KEYS: readonly SteppedKey[] = ["padX", "padY", "text"];

/** The atoms of the closed list (D14), in the order the editor shows them. */
export const COMPONENT_ATOM_NAMES = [
  "button",
  "badge",
  "input",
  "card",
] as const;

/** An atom a design system tunes. */
export type ComponentAtomName = (typeof COMPONENT_ATOM_NAMES)[number];

/** How an atom of the closed list compiles. */
export interface ComponentAtom {
  /** The Nuxt UI `ui` app config key the settings compile to. */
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
}

/**
 * The closed list of atoms a design system tunes, each compiled to its Nuxt
 * UI `ui` key: the stepped settings per scope, and the fill and color role as
 * `defaultVariants` of the whole atom.
 */
export const COMPONENT_ATOMS: ReadonlyMap<ComponentAtomName, ComponentAtom> =
  new Map<ComponentAtomName, ComponentAtom>([
    [
      "button",
      {
        ui: "button",
        slot: "base",
        keys: [...STEPPED_KEYS, "fill", "color"],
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
        keys: [...STEPPED_KEYS, "fill", "color"],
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
        keys: [...STEPPED_KEYS, "fill"],
        fills: ["outline", "soft", "subtle", "ghost", "none"],
        scoped: false,
        square: false,
        leading: true,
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

const WIDE_ONLY: ReadonlySet<string> = new Set(["fill", "color"]);

function settingValues(
  atom: ComponentAtom,
  key: AtomSettingKey,
): readonly string[] {
  if (key === "fill") return atom.fills;
  if (key === "color") return ROLES;
  return SETTING_STEPS[key];
}

const isRole = (name: string): boolean => ROLES.some((role) => role === name);

/** Whether `scope` names the whole atom, a role or a role and a fill of `atom`. */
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
                "the fill and the color role are defaults of the whole atom: set them under *",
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

/** The class a scope's settings put on the atom: `dms-tune-button--primary-solid`. */
export function tuneClass(atom: ComponentAtomName, scope: string): string {
  return `dms-tune-${atom}--${scope === EVERY_INSTANCE ? "all" : scope}`;
}

/**
 * A Nuxt UI compound variant: the variants it matches, and the classes it
 * adds per slot. A type, not an interface, so it reads as the plain record
 * an app config holds.
 */
export type AtomCompound = {
  readonly color?: string;
  readonly variant?: string;
  readonly square?: false;
  readonly leading?: false;
  readonly class: Readonly<Record<string, string>>;
};

/** What the settings add under one Nuxt UI `ui` key. */
export type AtomUi = {
  readonly defaultVariants?: Readonly<Record<string, string>>;
  readonly compoundVariants?: readonly AtomCompound[];
};

/** The `ui` app config the settings compile to, by Nuxt UI key. */
export type ComponentUi = Readonly<Record<string, AtomUi>>;

/** The variants a scope matches: none for the whole atom, the color, or the color and the fill. */
interface ScopeMatch {
  readonly color?: string;
  readonly variant?: string;
}

function scopeMatch(scope: string): ScopeMatch {
  if (scope === EVERY_INSTANCE) return {};
  const [color = "", variant] = scope.split("-");
  return variant === undefined ? { color } : { color, variant };
}

/** The classes of one scope, by the instances they reach. */
interface ScopeClasses {
  /** On every instance: the corner. */
  readonly always: readonly string[];
  /** On labelled instances: the padding and the text, when the atom keeps icon-only ones square. */
  readonly labelled: readonly string[];
  /** On instances without a leading icon: the start padding, when an icon holds its room there. */
  readonly noLeading: readonly string[];
}

const hasAny = (own: AtomSettings, keys: readonly SteppedKey[]): boolean =>
  keys.some((key) => own[key] !== undefined);

function scopeClasses(
  name: ComponentAtomName,
  scope: string,
  own: AtomSettings,
): ScopeClasses {
  const atom = atomOf(name);
  const base = tuneClass(name, scope);
  const corner = own.radius === undefined ? [] : [base];
  const box = hasAny(own, BOX_KEYS) ? [`${base}-box`] : [];
  const noLeading =
    atom.leading && own.padX !== undefined ? [`${base}-start`] : [];
  return atom.square
    ? { always: corner, labelled: box, noLeading }
    : { always: [...corner, ...box], labelled: [], noLeading };
}

function atomUi(
  name: ComponentAtomName,
  scopes: Readonly<Record<string, AtomSettings>>,
): AtomUi {
  const atom = atomOf(name);
  const wide = scopes[EVERY_INSTANCE] ?? {};
  const defaultVariants = new Map<string, string>();
  if (wide.fill !== undefined) defaultVariants.set("variant", wide.fill);
  if (wide.color !== undefined) defaultVariants.set("color", wide.color);
  const compoundVariants: AtomCompound[] = [];
  const add = (
    match: Omit<AtomCompound, "class">,
    classes: readonly string[],
  ): void => {
    if (classes.length > 0)
      compoundVariants.push({
        ...match,
        class: { [atom.slot]: classes.join(" ") },
      });
  };
  for (const [scope, own] of Object.entries(scopes)) {
    const classes = scopeClasses(name, scope, own);
    const match = scopeMatch(scope);
    add(match, classes.always);
    add({ ...match, square: false }, classes.labelled);
    add({ ...match, leading: false }, classes.noLeading);
  }
  return {
    ...(defaultVariants.size > 0 && {
      defaultVariants: Object.fromEntries(defaultVariants),
    }),
    ...(compoundVariants.length > 0 && { compoundVariants }),
  };
}

/**
 * The `ui` app config of the settings: `defaultVariants` for the fill and the
 * color, and compound variants putting each scope's classes on the slot of
 * every instance the scope reaches; the whole atom's match every instance.
 * An icon-only instance keeps its square box and takes the corner only; a
 * field with a leading icon keeps the padding that holds the icon. Only
 * arrays and records, so the DMS atoms read them apart from the DMS's own
 * config under the key.
 */
export function componentUi(components: ComponentSettings): ComponentUi {
  const ui = new Map<string, AtomUi>();
  for (const name of COMPONENT_ATOM_NAMES) {
    const scopes = components[name];
    if (scopes === undefined) continue;
    const entry = atomUi(name, scopes);
    if (
      entry.defaultVariants !== undefined ||
      entry.compoundVariants !== undefined
    )
      ui.set(atomOf(name).ui, entry);
  }
  return Object.fromEntries(ui);
}

/** The attribute that keeps an element and its descendants out of the settings: the mockup editor's chrome. */
export const CHROME_ATTRIBUTE = "data-dms-chrome";

function radiusValue(step: string): string {
  if (step === "none") return "0";
  if (step === "full") return "calc(infinity * 1px)";
  return `var(--radius-${step})`;
}

function cornerDeclarations(own: AtomSettings): string[] {
  return own.radius === undefined
    ? []
    : [`border-radius: ${radiusValue(own.radius)}`];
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

/** How many times a scope repeats its class: a variant beats its role, which beats the whole atom. */
function weight(scope: string): number {
  if (scope === EVERY_INSTANCE) return 1;
  return scope.includes("-") ? 3 : 2;
}

function scopeRules(
  name: ComponentAtomName,
  scope: string,
  own: AtomSettings,
): string[] {
  const { leading } = atomOf(name);
  const base = tuneClass(name, scope);
  const parts: [string, string[]][] = [
    ["", cornerDeclarations(own)],
    ["-box", boxDeclarations(own, leading)],
    ["-start", leading ? startDeclarations(own) : []],
  ];
  return parts.flatMap(([suffix, declarations]) =>
    declarations.length === 0
      ? []
      : [
          `  ${`.${base}${suffix}`.repeat(weight(scope))}:not([${CHROME_ATTRIBUTE}] *) { ${declarations.join("; ")}; }`,
        ],
  );
}

/**
 * The CSS of each scope's classes, in the utilities layer: the repeated class
 * and the chrome exclusion beat Nuxt UI's own size classes, and a narrower
 * scope beats a wider one. Empty without stepped settings.
 */
export function componentCss(components: ComponentSettings): string {
  const rules = COMPONENT_ATOM_NAMES.flatMap((name) =>
    Object.entries(components[name] ?? {}).flatMap(([scope, own]) =>
      scopeRules(name, scope, own),
    ),
  );
  return rules.length > 0 ? `@layer utilities {\n${rules.join("\n")}\n}\n` : "";
}
