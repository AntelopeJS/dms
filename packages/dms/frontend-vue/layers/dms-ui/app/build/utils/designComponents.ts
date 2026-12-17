import type {
  AtomSettings,
  ChoiceKey,
  ComponentAtomName,
  ComponentSettings,
  ShadowStyle,
} from "@antelopejs/dms-design";
import design from "virtual:dms-design";
import { z } from "zod";
import { type AtomName, atomKey } from "./atomKey";
import { DESIGN_ROLES, type DesignDocument } from "./designSystem";
import type { DesignChange } from "./designSystemEdits";

export { atomKey, type AtomName };

/** Where an atom's settings go: the design system's atom settings, or nowhere yet. */
export type AtomReach = "ui" | "none";

/** What the Tuner offers on an atom: the steps of each setting, and the fill an instance that names none draws. */
export interface AtomCatalogEntry {
  readonly settings: Readonly<Partial<Record<string, readonly string[]>>>;
  readonly via: AtomReach;
  readonly defaultFill: string | null;
}

/**
 * How the DMS default draws an instance that names no variant or color, by
 * the Nuxt UI key of each atom a design system's settings give a fill: the
 * DMS theme's default variants over Nuxt UI's.
 *
 * @internal
 */
export const DMS_ATOM_DEFAULTS = {
  button: { color: "primary", variant: "solid" },
  badge: { color: "primary", variant: "soft" },
  input: { variant: "outline" },
};

const DEFAULT_VARIANTS = new Map<string, { variant: string }>(
  Object.entries(DMS_ATOM_DEFAULTS),
);

const NOT_TUNED: AtomCatalogEntry = {
  settings: {},
  via: "none",
  defaultFill: null,
};

function isTunedName(name: string): name is ComponentAtomName {
  return Object.hasOwn(design.atoms, name);
}

/** Whether a setting of an atom is a named choice, such as the layout of the sidebar. */
export function isChoiceSetting(key: string): key is ChoiceKey {
  return Object.hasOwn(design.settingChoices, key);
}

function tunedEntry(name: ComponentAtomName): AtomCatalogEntry {
  const atom = design.atoms[name];
  if (atom === undefined) return NOT_TUNED;
  const settings = Object.fromEntries(
    atom.keys.map((key) => {
      if (key === "fill") return [key, atom.fills];
      if (key === "color") return [key, DESIGN_ROLES];
      if (isChoiceSetting(key)) return [key, design.settingChoices[key]];
      return [key, design.settingSteps[key]];
    }),
  );
  return {
    settings,
    via: "ui",
    defaultFill: DEFAULT_VARIANTS.get(atom.ui)?.variant ?? null,
  };
}

/** The named choices an atom offers, each with its values: the first is the default. */
export function choiceSettings(
  entry: AtomCatalogEntry,
): { key: ChoiceKey; values: readonly string[] }[] {
  return Object.entries(entry.settings).flatMap(([key, values]) =>
    values !== undefined && isChoiceSetting(key) ? [{ key, values }] : [],
  );
}

/**
 * The shadow styles of the cards and the controls, the first being the DMS
 * default's. The two shadows of the surface list the same styles, so the
 * panel's one control sets them together.
 */
export const SHADOW_STYLES: readonly ShadowStyle[] =
  design.settingChoices.cardShadow;

/** Each canvas atom's settings: the closed list of `@antelopejs/dms-design`, nothing for the atoms it does not tune yet. */
export const ATOM_CATALOG: Readonly<Record<AtomName, AtomCatalogEntry>> = {
  button: tunedEntry("button"),
  badge: tunedEntry("badge"),
  input: tunedEntry("input"),
  card: tunedEntry("card"),
  sidebar: tunedEntry("sidebar"),
  nav: tunedEntry("nav"),
  iconWell: tunedEntry("iconWell"),
  surface: tunedEntry("surface"),
  tabs: NOT_TUNED,
  status: NOT_TUNED,
  kpi: NOT_TUNED,
  table: NOT_TUNED,
  segmented: NOT_TUNED,
};

/**
 * The atoms of the closed list of `@antelopejs/dms-design` that the Components
 * canvas draws no card for, so the Tuner offers none of their settings. A
 * design system sets them in `theme.json`, through design_update or by hand,
 * and the stylesheet applies them.
 */
export const ATOMS_OFF_THE_CANVAS = [
  "label",
] as const satisfies readonly ComponentAtomName[];

/** An atom of the Components canvas that the design system tunes: the closed list but for the atoms off the canvas. */
export type CanvasAtomName = Exclude<
  ComponentAtomName,
  (typeof ATOMS_OFF_THE_CANVAS)[number]
>;

/** Whether the design system tunes `atom`, so a setting of it can be written. */
export function isTunedAtom(atom: AtomName): atom is CanvasAtomName {
  return isTunedName(atom);
}

const settingsSchema = z.record(
  z.string(),
  z.record(z.string(), z.record(z.string(), z.string())),
);

/** The atom settings `design/theme.json` holds, none for a document without them. */
export function componentSettings(
  document: DesignDocument | undefined,
): ComponentSettings {
  const parsed = settingsSchema.safeParse(document?.theme.components);
  if (!parsed.success) return {};
  const settings: Partial<
    Record<ComponentAtomName, Record<string, AtomSettings>>
  > = {};
  for (const [name, scopes] of Object.entries(parsed.data)) {
    if (isTunedName(name)) settings[name] = scopes;
  }
  return settings;
}

/**
 * The shadow style the cards and the controls share in the design system: the
 * DMS default's when it sets neither, and undefined when they differ, since
 * no one style then names them both.
 */
export function shadowStyleOf(
  document: DesignDocument | undefined,
): ShadowStyle | undefined {
  const wide = componentSettings(document).surface?.["*"];
  const [fallback] = SHADOW_STYLES;
  const card = wide?.cardShadow ?? fallback;
  if (card !== (wide?.controlShadow ?? fallback)) return undefined;
  return SHADOW_STYLES.find((style) => style === card);
}

/**
 * The change that gives the cards and the controls one shadow style. The
 * DMS default's style is written as nothing, so the design system holds no
 * setting for it.
 */
export function shadowChange(style: ShadowStyle): DesignChange {
  const value = style === SHADOW_STYLES[0] ? null : style;
  return {
    kind: "atoms",
    changes: (["cardShadow", "controlShadow"] as const).map((key) => ({
      kind: "atom",
      atom: "surface",
      scope: "*",
      key,
      value,
    })),
  };
}

/** The settings of `atom` by scope, none for an atom the design system does not tune. */
export function settingsOf(
  settings: ComponentSettings,
  atom: AtomName,
): Readonly<Record<string, AtomSettings>> {
  return isTunedAtom(atom) ? (settings[atom] ?? {}) : {};
}

/** The fill an instance of `atom` that names none draws: the design system's, else the theme's. */
export function defaultFillOf(
  atom: AtomName,
  settings: ComponentSettings,
): string | null {
  if (!isTunedAtom(atom)) return ATOM_CATALOG[atom].defaultFill;
  return settings[atom]?.["*"]?.fill ?? ATOM_CATALOG[atom].defaultFill;
}

type Translate = (key: string, values?: Record<string, string>) => string;

const KEY = "dms.mockup.design_system";

/**
 * An atom variant's name: the editor's word when it has one, else its parts
 * (`neutral, link`), for a variant no word names.
 */
export function variantLabel(
  atom: string,
  variant: string,
  t: Translate,
  te: (key: string) => boolean,
): string {
  const key = `${KEY}.variant_${atom}_${variant}`;
  if (te(key)) return t(key);
  return variant
    .split("-")
    .map((part) =>
      te(`${KEY}.value_${part}`) ? t(`${KEY}.value_${part}`) : part,
    )
    .join(", ");
}
