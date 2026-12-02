import { DMS_ATOMS, type DmsAtomKey } from "./atoms";

/** The attribute naming the atoms an element is the root of, innermost first. */
export const ATOM_ATTRIBUTE = "data-dms-atom";

/** The attribute naming each atom's variant, in the order of {@link ATOM_ATTRIBUTE}. */
export const ATOM_VARIANT_ATTRIBUTE = "data-dms-atom-variant";

/** The variant of an atom drawn as it comes. */
const DEFAULT_ATOM_VARIANT = "default";

/** An atom whose root an element is, and the variant it is drawn in. */
export interface AtomMark {
  atom: DmsAtomKey;
  variant: string;
}

/** The atoms an element is the root of, each with its variant. */
export type AtomRoots = Partial<Record<DmsAtomKey, string>>;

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

function isAtomKey(name: string): name is DmsAtomKey {
  return Object.hasOwn(DMS_ATOMS, name);
}

/** The atoms `element` is marked the root of, in their order; unknown names are left out. */
export function atomMarks(element: Element): AtomMark[] {
  const atoms = (element.getAttribute(ATOM_ATTRIBUTE) ?? "").split(" ");
  const variants = (element.getAttribute(ATOM_VARIANT_ATTRIBUTE) ?? "").split(
    " ",
  );
  return atoms.flatMap((atom, index) =>
    isAtomKey(atom)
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
