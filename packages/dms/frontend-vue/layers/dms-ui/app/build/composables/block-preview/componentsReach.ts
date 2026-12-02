import { ATOM_ATTRIBUTE, atomMarks, type MarkedAtom } from "../../atoms/marker";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import { type CardReach, unitReach } from "../../utils/canvasReach";
import { cardById } from "../../utils/designComposition";
import { type AtomName, atomKey } from "../../utils/designComponents";

/** Whether a change would reach an atom's variant: the predicate a hovered "Apply to" choice is. */
export type ReachTest = (atom: AtomName, variant: string) => boolean;

/** What a hovered "Apply to" choice would change on the canvas: each card it reaches, and where in the world, for what is off screen. */
export interface CanvasReach {
  rects: readonly PreviewRect[];
  cards: ReadonlyMap<string, CardReach>;
}

/** The canvas atom each marked atom is drawn as: a table's tabs are the tabs, a segmented control the segmented atom. */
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

/** Whether `test` reaches an atom `element` is marked the root of, by P5c's `data-dms-atom` markers. */
function isReachedInstance(element: Element, test: ReachTest): boolean {
  return atomMarks(element).some((mark) => {
    const atom = CANVAS_ATOM_OF_MARK.get(mark.atom);
    return atom !== undefined && test(atom, mark.variant);
  });
}

/** The rows and figures of an atom card, one per variant; every other card is searched for instances. */
export const VARIANT_UNITS =
  "[data-dms-workshop-row], [data-dms-design-variant]";

/** Where `node` sits in `root`, from the layout boxes up to it: a transform does not change them. */
function offsetIn(node: HTMLElement, root: HTMLElement) {
  let x = 0;
  let y = 0;
  for (
    let at: Element | null = node;
    at instanceof HTMLElement && at !== root;
    at = at.offsetParent
  ) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y };
}

/** The layout box of `node` in `root`, which must be one of its offset parents. */
export const rectIn = (node: HTMLElement, root: HTMLElement): PreviewRect => ({
  ...offsetIn(node, root),
  width: node.offsetWidth,
  height: node.offsetHeight,
});

/** The variant a row or a figure of an atom card draws. */
function unitVariant(card: string, unit: HTMLElement) {
  const key = unit.dataset.dmsWorkshopRow ?? unit.dataset.dmsDesignVariant;
  return cardById(card)?.family?.variants.find(
    (entry) => atomKey(entry.atom, entry.variant) === key,
  );
}

/** What a change reaches in one card: as its body draws it, and the elements themselves. */
interface CardFound {
  reach: CardReach | undefined;
  found: HTMLElement[];
}

/** What `test` reaches in one card. */
function reachIn(card: HTMLElement, test: ReachTest): CardFound {
  const id = card.dataset.dmsComponentCard ?? "";
  const body = card.querySelector<HTMLElement>(
    "[data-dms-component-card-body]",
  );
  if (!body) return { reach: undefined, found: [] };
  const units = [...card.querySelectorAll<HTMLElement>(VARIANT_UNITS)];
  if (units.length) {
    const marked = units.map((unit) => {
      const sample = unitVariant(id, unit);
      return { unit, isReached: !!sample && test(sample.atom, sample.variant) };
    });
    return {
      reach: unitReach(
        marked.map(({ unit, isReached }) => ({
          rect: rectIn(unit, body),
          isReached,
        })),
      ),
      found: marked.filter((entry) => entry.isReached).map(({ unit }) => unit),
    };
  }
  const found = [
    ...body.querySelectorAll<HTMLElement>(`[${ATOM_ATTRIBUTE}]`),
  ].filter((element) => isReachedInstance(element, test));
  const pads = found.map((element) => ({
    ...rectIn(element, body),
    radius: getComputedStyle(element).borderRadius,
  }));
  return { reach: pads.length ? { kind: "pads", pads } : undefined, found };
}

/** Every row of an atom card and every instance elsewhere a change would reach, card by card. */
export function findReach(world: HTMLElement, test: ReachTest): CanvasReach {
  const rects: PreviewRect[] = [];
  const cards = new Map<string, CardReach>();
  for (const card of world.querySelectorAll<HTMLElement>(
    "[data-dms-component-card]",
  )) {
    const { reach, found } = reachIn(card, test);
    if (!reach) continue;
    cards.set(card.dataset.dmsComponentCard ?? "", reach);
    for (const element of found) rects.push(rectIn(element, world));
  }
  return { rects, cards };
}
