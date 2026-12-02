import { DMS_ATOMS, type DmsAtomKey } from "./atoms";

/** The attribute naming the atoms an element is the root of, innermost first. */
export const ATOM_ATTRIBUTE = "data-dms-atom";

/** The attribute naming each atom's variant, in the order of {@link ATOM_ATTRIBUTE}. */
export const ATOM_VARIANT_ATTRIBUTE = "data-dms-atom-variant";

const DEFAULT_ATOM_VARIANT = "default";

/**
 * The Nuxt UI atoms an element may be marked the root of besides the DMS
 * atoms: they have their own `ui` key and no DMS component, so a surface that
 * draws one marks it itself, as the mockup editor's samples do.
 */
const NUXT_UI_ATOMS = ["button", "input"] as const;

const NUXT_UI_ATOM_NAMES: ReadonlySet<string> = new Set(NUXT_UI_ATOMS);

/** The name of an atom a marker carries: a DMS atom's `ui` key, or a Nuxt UI atom's. */
export type MarkedAtom = DmsAtomKey | (typeof NUXT_UI_ATOMS)[number];

/** An atom whose root an element is, and the variant it is drawn in. */
export interface AtomMark {
  atom: MarkedAtom;
  variant: string;
}

/** The atoms an element is the root of, each with its variant. */
export type AtomRoots = Partial<Record<MarkedAtom, string>>;

/** The attributes an atom's root carries, so the page names it by `closest()`. */
export interface AtomMarker {
  [ATOM_ATTRIBUTE]: string;
  [ATOM_VARIANT_ATTRIBUTE]?: string;
}

/**
 * The attributes marking an element as the root of `roots`, in their order:
 * the atom itself first, then an atom it is also drawn as (a table's frame is
 * a card). The variant attribute is left out when every variant is the default.
 */
export function atomMarker(roots: AtomRoots): AtomMarker {
  const marks = Object.entries(roots);
  const marker: AtomMarker = {
    [ATOM_ATTRIBUTE]: marks.map(([atom]) => atom).join(" "),
  };
  const variants = marks.map(([, variant]) => variant);
  if (variants.some((variant) => variant !== DEFAULT_ATOM_VARIANT))
    marker[ATOM_VARIANT_ATTRIBUTE] = variants.join(" ");
  return marker;
}

function isMarkedAtom(name: string): name is MarkedAtom {
  return Object.hasOwn(DMS_ATOMS, name) || NUXT_UI_ATOM_NAMES.has(name);
}

/** The atoms `element` is marked the root of, in their order; unknown names are left out. */
export function atomMarks(element: Element): AtomMark[] {
  const atoms = (element.getAttribute(ATOM_ATTRIBUTE) ?? "").split(" ");
  const variants = (element.getAttribute(ATOM_VARIANT_ATTRIBUTE) ?? "").split(
    " ",
  );
  return atoms.flatMap((atom, index) =>
    isMarkedAtom(atom)
      ? [{ atom, variant: variants[index] || DEFAULT_ATOM_VARIANT }]
      : [],
  );
}

/** The innermost atom root around `target`, `target` included, and the atoms it is the root of. */
export function atomAt(
  target: Element,
): { root: Element; marks: AtomMark[] } | undefined {
  const root = target.closest(`[${ATOM_ATTRIBUTE}]`);
  if (!root) return undefined;
  const marks = atomMarks(root);
  return marks.length > 0 ? { root, marks } : undefined;
}
