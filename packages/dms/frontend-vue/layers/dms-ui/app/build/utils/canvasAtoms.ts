import type { AtomMark, MarkedAtom } from "../atoms/marker";
import type { AtomName } from "./designComponents";

const CANVAS_ATOM_OF_MARK: ReadonlyMap<MarkedAtom, AtomName> = new Map<
  MarkedAtom,
  AtomName
>([
  ["button", "button"],
  ["input", "input"],
  ["badge", "badge"],
  ["card", "card"],
  ["table", "table"],
  ["tableTabs", "tabs"],
  ["segmentedControl", "segmented"],
]);

/** An atom of the Components canvas a marked element is drawn as, with its variant. */
export interface CanvasAtom {
  atom: AtomName;
  variant: string;
}

const CANVAS_ATOMS: ReadonlySet<string> = new Set(CANVAS_ATOM_OF_MARK.values());

/** The canvas atom a report of the preview names, none for a name the canvas does not draw. */
export function reportedCanvasAtom(reported: {
  atom: string;
  variant: string;
}): CanvasAtom | undefined {
  const { atom, variant } = reported;
  return isCanvasAtom(atom) ? { atom, variant } : undefined;
}

function isCanvasAtom(name: string): name is AtomName {
  return CANVAS_ATOMS.has(name);
}

/** The canvas atom a marker names, none for a marked atom the canvas does not draw. */
export function canvasAtomOf(mark: AtomMark): CanvasAtom | undefined {
  const atom = CANVAS_ATOM_OF_MARK.get(mark.atom);
  return atom && { atom, variant: mark.variant };
}
