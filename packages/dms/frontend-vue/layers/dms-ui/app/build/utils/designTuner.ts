import type { ComponentSettings } from "@antelopejs/dms-design";
import {
  ATOM_CATALOG,
  type AtomName,
  defaultFillOf,
  isTunedAtom,
  variantLabel,
} from "./designComponents";
import { REGISTRY_FAMILIES } from "./designRegistry";
import type { AtomUsage } from "./mockupAtomUsage";

/**
 * How wide a Tuner change reaches: one variant (a role and a fill), the role's
 * family across its fills, or the whole atom. ↑ widens, ↓ narrows.
 */
export type TunerLevel = "variant" | "role" | "atom";

/** The settings the Tuner draws as controls: the pad, two step sliders, the fill and the role. */
export type TunerKey = "padX" | "padY" | "text" | "radius" | "fill" | "color";

/** What the Tuner is on: an atom, and the role and fill its variant has when it has them. */
export interface TunerTarget {
  atom: AtomName;
  /** The variant as the registry and the preview name it: `primary-default`, `success`, `search`. */
  variant: string;
  role: string | null;
  fill: string | null;
}

const ROLE_FILL_ATOMS: readonly AtomName[] = ["button", "badge"];
const ROLE_ATOMS: readonly AtomName[] = ["button", "badge", "status"];

/**
 * The target of an atom variant. A `default` fill is the fill the atom
 * draws when an instance names none: the project's own default, else the
 * theme's.
 */
export function tunerTarget(
  atom: AtomName,
  variant: string,
  settings: ComponentSettings,
): TunerTarget {
  if (!ROLE_ATOMS.includes(atom))
    return { atom, variant, role: null, fill: null };
  if (!ROLE_FILL_ATOMS.includes(atom)) {
    return {
      atom,
      variant,
      role: variant.split("-")[0] ?? variant,
      fill: null,
    };
  }
  const [role = "primary", named = "default"] = variant.split("-");
  const fill = named === "default" ? defaultFillOf(atom, settings) : named;
  return { atom, variant, role, fill };
}

/**
 * The registry's name of a variant the preview reports: the preview names
 * the fill an instance draws, the registry names `default` an instance that
 * names no fill, so a reported fill that is the atom's default lands on that
 * row when the registry has it.
 */
export function registryVariantOf(
  atom: AtomName,
  variant: string,
  settings: ComponentSettings,
): string {
  const variants = REGISTRY_FAMILIES.flatMap((family) => family.variants);
  const known = (name: string) =>
    variants.some((entry) => entry.atom === atom && entry.variant === name);
  if (known(variant) || !ROLE_FILL_ATOMS.includes(atom)) return variant;
  const [role, fill] = variant.split("-");
  const named = `${role}-default`;
  return fill === defaultFillOf(atom, settings) && known(named)
    ? named
    : variant;
}

/** The scope of `theme.json`'s `components` a change at `level` writes under. */
export function scopeOf(target: TunerTarget, level: TunerLevel): string {
  if (level === "atom" || !target.role) return "*";
  if (level === "role" || !target.fill) return target.role;
  return `${target.role}-${target.fill}`;
}

function scopesOf(target: TunerTarget): string[] {
  const variant = scopeOf(target, "variant");
  const role = scopeOf(target, "role");
  return [...new Set([variant, role, "*"])];
}

/** The value `target` draws for `key`, and the scope it comes from; none when the theme's own applies. */
export function effectiveSetting(
  components: ComponentSettings,
  target: TunerTarget,
  key: TunerKey,
): { value: string; scope: string } | undefined {
  const scopes = isTunedAtom(target.atom)
    ? (components[target.atom] ?? {})
    : {};
  for (const scope of scopesOf(target)) {
    const value = scopes[scope]?.[key];
    if (value !== undefined) return { value, scope };
  }
  return undefined;
}

const LEVELS: readonly TunerLevel[] = ["variant", "role", "atom"];

/**
 * The wider reach the value `target` draws for `key` is set at, seen from
 * `level`: "All buttons" for a radius set on every button and seen on one
 * variant. None when the value is set at `level`, only narrower, or nowhere.
 */
export function widerSource(
  components: ComponentSettings,
  target: TunerTarget,
  key: TunerKey,
  level: TunerLevel,
): TunerLevel | undefined {
  const from = effectiveSetting(components, target, key)?.scope;
  if (!from || from === scopeOf(target, level)) return undefined;
  return LEVELS.slice(LEVELS.indexOf(level) + 1).find(
    (wider) => scopeOf(target, wider) === from,
  );
}

const fillOfUsage = (variant: string, defaultFill: string | null): string => {
  const [role = "", fill = "default"] = variant.split("-");
  return `${role}-${fill === "default" ? (defaultFill ?? fill) : fill}`;
};

/** Whether a change to `target` at `level` reaches an instance of `atom` in `variant`; `defaultFill` is what a `default` instance draws. */
export function reaches(
  instance: { atom: AtomName; variant: string },
  options: {
    target: TunerTarget;
    level: TunerLevel;
    defaultFill: string | null;
  },
): boolean {
  const { target, level, defaultFill } = options;
  if (instance.atom !== target.atom) return false;
  if (level === "atom" || !target.role) return true;
  if (!target.fill) return instance.variant === target.variant;
  if (level === "role") return instance.variant.startsWith(`${target.role}-`);
  return (
    fillOfUsage(instance.variant, defaultFill) ===
    `${target.role}-${target.fill}`
  );
}

/** The places of the mockup a change at `level` reaches (its ×N); `defaultFill` is what a `default` usage draws. */
export function usagesAt(
  usages: readonly AtomUsage[],
  target: TunerTarget,
  level: TunerLevel,
  defaultFill: string | null,
): AtomUsage[] {
  return usages.filter((usage) =>
    reaches(usage, { target, level, defaultFill }),
  );
}

/**
 * The usages a rung of `target` stands for: what a change at `level` reaches,
 * or, for an atom the Tuner cannot write, the instances of its variant.
 */
export function rungUsages(options: {
  target: TunerTarget;
  usages: readonly AtomUsage[];
  settings: ComponentSettings;
  level: TunerLevel;
}): AtomUsage[] {
  const { target, usages, settings, level } = options;
  if (ATOM_CATALOG[target.atom].via !== "ui") {
    return usages.filter(
      (usage) => usage.atom === target.atom && usage.variant === target.variant,
    );
  }
  return usagesAt(usages, target, level, defaultFillOf(target.atom, settings));
}

/** A step of the Tuner's selection ladder: how far in the design system a change reaches. */
export interface TunerRung {
  id: TunerLevel;
  /** What it reaches, in plain words: "Primary, solid buttons", "All primary buttons", "All buttons". */
  label: string;
  /** Its name as a choice of "Apply to": "This variant", the role, "All buttons". */
  short: string;
  /** How many places of the mockup a change reaches. */
  count?: number;
}

const capitalised = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

type Translate = (key: string, values?: Record<string, string>) => string;
const K = "dms.mockup.design_system";

/**
 * The design rungs of a target, narrowest first, named in plain words and
 * counted: "Primary, solid buttons ×7", "All primary buttons ×9",
 * "All buttons ×30". An atom the Tuner cannot write gets one rung, its
 * variant and its count.
 */
export function designRungs(options: {
  target: TunerTarget;
  usages: readonly AtomUsage[];
  settings: ComponentSettings;
  t: Translate;
  te: (key: string) => boolean;
}): TunerRung[] {
  const { target, usages, settings, t, te } = options;
  const count = (level: TunerLevel): number =>
    rungUsages({ target, usages, settings, level }).length;
  const variantRung = (variant: string): string =>
    capitalised(
      t(`${K}.tuner.variant_rung`, {
        variant: variantLabel(target.atom, variant, t, te),
        atoms: te(`${K}.tuner.atoms_${target.atom}`)
          ? t(`${K}.tuner.atoms_${target.atom}`)
          : t(`${K}.atom_${target.atom}`),
      }),
    );
  if (ATOM_CATALOG[target.atom].via !== "ui") {
    const label = variantRung(target.variant);
    return [{ id: "atom", label, short: label, count: count("atom") }];
  }
  const everyLabel = t(`${K}.tuner.every_${target.atom}`);
  const every: TunerRung = {
    id: "atom",
    label: everyLabel,
    short: everyLabel,
    count: count("atom"),
  };
  if (!target.role || !target.fill) return [every];
  return [
    {
      id: "variant",
      label: variantRung(`${target.role}-${target.fill}`),
      short: t(`${K}.tuner.apply_variant`),
      count: count("variant"),
    },
    {
      id: "role",
      label: t(`${K}.tuner.family_${target.atom}`, {
        role: t(`${K}.tuner.of_role_${target.role}`),
      }),
      short: t(`${K}.role_${target.role}`),
      count: count("role"),
    },
    every,
  ];
}
