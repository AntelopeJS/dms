import { toRaw } from "vue";
import { PREVIEW_THEMES, type PreviewTheme } from "../../utils/blockPreview";
import { isRecord } from "../../utils/blockPreviewChannel";
import { isString } from "#dms-core/app/utils/type-check";
import type {
  DmsBrandingLogo,
  DmsUiConfig,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type {
  PreviewAtoms,
  PreviewSystemLogos,
  PreviewVariables,
} from "../../utils/blockPreviewVariables";
import { DMS_ATOM_DEFAULTS } from "../../utils/designAtomDefaults";

/** The selector each scheme's variables are set under, as the compiled design system sets them, so a dark part of a light page reads the dark values. */
const SCHEME_SELECTORS: Readonly<Record<PreviewTheme, string>> = {
  light: ":root",
  dark: ".dark",
};

/**
 * Marks the style element that holds the variables the preview was handed,
 * and `<html>` once a set is applied: an element that copies the page's
 * variables, such as a sketch, watches that attribute to copy them again.
 */
export const PREVIEW_VARIABLES_ATTRIBUTE = "data-dms-preview-variables";

function variablesSheet(): CSSStyleSheet | null {
  let element = document.head.querySelector<HTMLStyleElement>(
    `style[${PREVIEW_VARIABLES_ATTRIBUTE}]`,
  );
  if (!element) {
    element = document.createElement("style");
    element.setAttribute(PREVIEW_VARIABLES_ATTRIBUTE, "");
    document.head.append(element);
  }
  return element.sheet;
}

/**
 * Sets `variables` on the preview's own document alone, in place of the last
 * set: one rule per scheme, after every stylesheet and outside any layer, so
 * it wins over the compiled design system. Each value goes through
 * `setProperty`, which reads it as one declaration's value and nothing more.
 */
export function applyVariables(
  variables: PreviewVariables,
  page?: { brand?: { logo?: DmsBrandingLogo }; ui?: AtomConfigs },
): void {
  const sheet = variablesSheet();
  if (!sheet) return;
  while (sheet.cssRules.length > 0) sheet.deleteRule(0);
  let count = 0;
  for (const scheme of PREVIEW_THEMES) {
    const values = variables[scheme];
    if (!values) continue;
    const rule =
      sheet.cssRules[
        sheet.insertRule(`${SCHEME_SELECTORS[scheme]}{}`, sheet.cssRules.length)
      ];
    if (!(rule instanceof CSSStyleRule)) continue;
    for (const [name, value] of Object.entries(values)) {
      rule.style.setProperty(name, value);
      count += 1;
    }
  }
  document.documentElement.setAttribute(
    PREVIEW_VARIABLES_ATTRIBUTE,
    String(count),
  );
  applySystemFaces(variables.assets?.faces);
  applySystemLogo(page?.brand?.logo, variables.assets?.logo);
  applySystemAtoms(page?.ui, variables.atoms);
}

const FACES_ATTRIBUTE = "data-dms-system-faces";

/**
 * Loads the `@font-face` rules of a design system into `document`, in place
 * of the last ones, or removes them with no URL: the fonts the system names
 * and the ★ system does not then draw. The last ones stay until the new ones
 * are loaded.
 */
export function applySystemFaces(
  href: string | undefined,
  target: Document = document,
): void {
  const standing = [
    ...target.head.querySelectorAll<HTMLLinkElement>(
      `link[${FACES_ATTRIBUTE}]`,
    ),
  ];
  const removeStanding = () => standing.forEach((link) => link.remove());
  if (href === undefined) {
    removeStanding();
    return;
  }
  if (standing.at(-1)?.getAttribute("href") === href) return;
  const link = target.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute(FACES_ATTRIBUTE, "");
  target.head.append(link);
  link.addEventListener("load", removeStanding, { once: true });
}

const SIDEBAR_LOGO_SLOTS = ["default", "collapsed"] as const;

interface DrawnLogo {
  projectLogo: DmsLogoSources;
  systemLogo: DmsLogoSources | undefined;
}

const drawnLogos = new WeakMap<
  DmsBrandingLogo,
  Partial<Record<(typeof SIDEBAR_LOGO_SLOTS)[number], DrawnLogo>>
>();

const sameSources = (a: DmsLogoSources, b: DmsLogoSources): boolean =>
  a.light === b.light && a.dark === b.dark;

/**
 * Draws the sidebar's logos of a design system, the full one and the
 * folded sidebar's, in place of the project's in a page preview, or the
 * project's again for a slot the system draws none of. The project's logo
 * is the one the page's config holds when no system logo of ours stands, so
 * a logo the config changed meanwhile (a replacement that deleted the old
 * file) is the one given back, never the first one the preview saw.
 */
export function applySystemLogo(
  logo: DmsBrandingLogo | undefined,
  system: PreviewSystemLogos | undefined,
): void {
  if (!logo) return;
  const slots = drawnLogos.get(logo) ?? {};
  drawnLogos.set(logo, slots);
  for (const slot of SIDEBAR_LOGO_SLOTS) {
    const standing = logo[slot];
    const before = slots[slot];
    const isOurs =
      before?.systemLogo !== undefined &&
      sameSources(standing, before.systemLogo);
    const projectLogo = isOurs ? before.projectLogo : { ...standing };
    const files = system?.[slot];
    if (files) {
      logo[slot] = { ...files };
      slots[slot] = { projectLogo, systemLogo: { ...files } };
      continue;
    }
    if (isOurs) logo[slot] = { ...projectLogo };
    slots[slot] = { projectLogo, systemLogo: undefined };
  }
}

const ATOMS_ATTRIBUTE = "data-dms-preview-atoms";
const SURFACE_ATTRIBUTE = "data-dms-design-surface";

type DefaultVariants = Readonly<Record<string, string>>;

const DMS_DEFAULTS = new Map<string, DefaultVariants>(
  Object.entries(DMS_ATOM_DEFAULTS),
);

/** The app config's `ui`: by Nuxt UI key, the config of an atom. */
export type AtomConfigs = DmsUiConfig;

interface DrawnDefaults {
  before: DefaultVariants | undefined;
  ours: DefaultVariants;
  created: boolean;
}

const drawnDefaults = new WeakMap<AtomConfigs, Map<string, DrawnDefaults>>();

function isDefaultVariants(value: unknown): value is DefaultVariants {
  return isRecord(value) && Object.values(value).every(isString);
}

function applyAtomDefaults(
  ui: AtomConfigs,
  atoms: PreviewAtoms | undefined,
): void {
  const drawn = drawnDefaults.get(ui) ?? new Map<string, DrawnDefaults>();
  drawnDefaults.set(ui, drawn);
  const keys = new Set([
    ...drawn.keys(),
    ...(atoms ? [...DMS_DEFAULTS.keys(), ...Object.keys(atoms.ui)] : []),
  ]);
  for (const key of keys) {
    const held = drawn.get(key);
    const standingEntry = ui[key];
    const entry = isRecord(standingEntry) ? standingEntry : undefined;
    const standing = isDefaultVariants(entry?.defaultVariants)
      ? toRaw(entry.defaultVariants)
      : undefined;
    const isOurs = held !== undefined && standing === held.ours;
    if (!atoms) {
      if (held && entry && isOurs) {
        if (held.before === undefined) delete entry.defaultVariants;
        else entry.defaultVariants = held.before;
        if (held.created && Object.keys(entry).length === 0)
          Reflect.deleteProperty(ui, key);
      }
      drawn.delete(key);
      continue;
    }
    const before = isOurs ? held.before : standing;
    const own = Object.hasOwn(atoms.ui, key)
      ? atoms.ui[key]?.defaultVariants
      : undefined;
    const ours = { ...before, ...DMS_DEFAULTS.get(key), ...own };
    if (entry) entry.defaultVariants = ours;
    else ui[key] = { defaultVariants: ours };
    drawn.set(key, {
      before,
      ours,
      created: isOurs ? held.created : entry === undefined,
    });
  }
}

/**
 * Draws the atom settings of a design system in a page preview, in place of
 * the last ones, or takes them off with none: its rules in a style element,
 * `<html>` marked as a design surface so the rules reach the page and the
 * platform's own stop, and the default variants of the atoms over the app
 * config's. The app config's own come back once the atoms go.
 */
export function applySystemAtoms(
  ui: AtomConfigs | undefined,
  atoms: PreviewAtoms | undefined,
  target: Document = document,
): void {
  const element = target.head.querySelector<HTMLStyleElement>(
    `style[${ATOMS_ATTRIBUTE}]`,
  );
  const drawn = atoms !== undefined;
  if (drawn) {
    const style = element ?? target.createElement("style");
    style.setAttribute(ATOMS_ATTRIBUTE, "");
    if (style.textContent !== atoms.css) style.textContent = atoms.css;
    if (!element) target.head.append(style);
    target.documentElement.setAttribute(SURFACE_ATTRIBUTE, "");
  } else {
    element?.remove();
    target.documentElement.removeAttribute(SURFACE_ATTRIBUTE);
  }
  if (ui) applyAtomDefaults(ui, atoms);
}
