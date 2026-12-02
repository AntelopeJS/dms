import {
  type AtomSettings,
  COMPONENT_ATOM_NAMES,
  COMPONENT_ATOMS,
  ROLES,
  type ComponentAtomName,
  type ComponentSettings,
  SETTING_STEPS,
} from "@antelopejs/dms-design";
import { z } from "zod";
import type { DesignDocument } from "./designSystem";

/** An atom the Components canvas draws: the closed list a design system tunes, and the public atoms the blocks render. */
export type AtomName =
  | "button"
  | "badge"
  | "input"
  | "tabs"
  | "card"
  | "status"
  | "kpi"
  | "table"
  | "segmented";

/** Where an atom's settings go: the design system's atom settings, or nowhere yet. */
export type AtomReach = "ui" | "none";

/** What the Tuner offers on an atom: the steps of each setting, and the fill an instance that names none draws. */
export interface AtomCatalogEntry {
  readonly settings: Readonly<Partial<Record<string, readonly string[]>>>;
  readonly via: AtomReach;
  readonly defaultFill: string | null;
}

/** The fill each atom's Nuxt UI component draws when an instance names none, before a design system sets one. */
const THEME_DEFAULT_FILL: Readonly<Partial<Record<AtomName, string>>> = {
  button: "solid",
  badge: "soft",
  input: "outline",
};

const NOT_TUNED: AtomCatalogEntry = {
  settings: {},
  via: "none",
  defaultFill: null,
};

function tunedEntry(name: ComponentAtomName): AtomCatalogEntry {
  const atom = COMPONENT_ATOMS.get(name);
  if (atom === undefined) return NOT_TUNED;
  const settings = Object.fromEntries(
    atom.keys.map((key) => {
      if (key === "fill") return [key, atom.fills];
      if (key === "color") return [key, ROLES];
      return [key, SETTING_STEPS[key]];
    }),
  );
  return {
    settings,
    via: "ui",
    defaultFill: THEME_DEFAULT_FILL[name] ?? null,
  };
}

/** Each canvas atom's settings: the closed list of `@antelopejs/dms-design`, nothing for the atoms it does not tune yet. */
export const ATOM_CATALOG: Readonly<Record<AtomName, AtomCatalogEntry>> = {
  button: tunedEntry("button"),
  badge: tunedEntry("badge"),
  input: tunedEntry("input"),
  card: tunedEntry("card"),
  tabs: NOT_TUNED,
  status: NOT_TUNED,
  kpi: NOT_TUNED,
  table: NOT_TUNED,
  segmented: NOT_TUNED,
};

const TUNED_ATOMS: ReadonlySet<string> = new Set(COMPONENT_ATOM_NAMES);

/** Whether the design system tunes `atom`, so a setting of it can be written. */
export function isTunedAtom(atom: AtomName): atom is ComponentAtomName {
  return TUNED_ATOMS.has(atom);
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
  for (const name of COMPONENT_ATOM_NAMES) {
    const scopes = parsed.data[name];
    if (scopes !== undefined) settings[name] = scopes;
  }
  return settings;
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

/** The key of an atom variant: `button:primary-solid`. */
export const atomKey = (atom: AtomName, variant: string): string =>
  `${atom}:${variant}`;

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
