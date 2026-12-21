import {
  type AtomSettings,
  atomOf,
  COMPONENT_ATOM_NAMES,
  type ComponentAtomName,
  type ComponentSettings,
  EVERY_INSTANCE,
} from "./components";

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
