import { DMS_ATOMS, type DmsAtomKey } from "./atoms";
import { ATOM_CLASS_PREFIX, ATOM_VARIANT_CLASS_PREFIX } from "./markerClass";

/** The attribute naming the atoms an element is the root of, innermost first. */
export const ATOM_ATTRIBUTE = "data-dms-atom";

/** The attribute naming each atom's variant, in the order of {@link ATOM_ATTRIBUTE}. */
export const ATOM_VARIANT_ATTRIBUTE = "data-dms-atom-variant";

const DEFAULT_ATOM_VARIANT = "default";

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

function classMark(element: Element): AtomMark | undefined {
  let atom: string | undefined;
  let variant = DEFAULT_ATOM_VARIANT;
  for (const name of element.classList) {
    if (name.startsWith(ATOM_VARIANT_CLASS_PREFIX))
      variant = name.slice(ATOM_VARIANT_CLASS_PREFIX.length);
    else if (name.startsWith(ATOM_CLASS_PREFIX))
      atom = name.slice(ATOM_CLASS_PREFIX.length);
  }
  return atom !== undefined && isMarkedAtom(atom)
    ? { atom, variant }
    : undefined;
}

/**
 * The atoms `element` is marked the root of, in their order: those its
 * attributes name, then the one its theme's class names when no attribute
 * does; unknown names are left out.
 */
export function atomMarks(element: Element): AtomMark[] {
  const atoms = (element.getAttribute(ATOM_ATTRIBUTE) ?? "").split(" ");
  const variants = (element.getAttribute(ATOM_VARIANT_ATTRIBUTE) ?? "").split(
    " ",
  );
  const marked = atoms.flatMap((atom, index) =>
    isMarkedAtom(atom)
      ? [{ atom, variant: variants[index] || DEFAULT_ATOM_VARIANT }]
      : [],
  );
  const byClass = classMark(element);
  return byClass && !marked.some((mark) => mark.atom === byClass.atom)
    ? [...marked, byClass]
    : marked;
}

const MARKER_SELECTOR = `[${ATOM_ATTRIBUTE}], [class*="${ATOM_CLASS_PREFIX}"]`;

/** The innermost atom root around `target`, `target` included, and the atoms it is the root of. */
export function atomAt(
  target: Element,
): { root: Element; marks: AtomMark[] } | undefined {
  const root = target.closest(MARKER_SELECTOR);
  if (!root) return undefined;
  const marks = atomMarks(root);
  return marks.length > 0 ? { root, marks } : undefined;
}

/** Every element under `root` marked the root of an atom, by attribute or by class. */
export function markedAtoms(root: ParentNode): Element[] {
  return [...root.querySelectorAll(MARKER_SELECTOR)].filter(
    (element) => atomMarks(element).length > 0,
  );
}
