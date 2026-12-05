import { atomMarks, markedAtoms } from "../../atoms/marker";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import { canvasAtomOf } from "../../utils/canvasAtoms";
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

function isReachedInstance(element: Element, test: ReachTest): boolean {
  return atomMarks(element).some((mark) => {
    const found = canvasAtomOf(mark);
    return found !== undefined && test(found.atom, found.variant);
  });
}

/** The rows and figures of an atom card, one per variant; every other card is searched for instances. */
export const VARIANT_UNITS =
  "[data-dms-workshop-row], [data-dms-design-variant]";

function layoutOffsetIn(node: HTMLElement, root: HTMLElement) {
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
  ...layoutOffsetIn(node, root),
  width: node.offsetWidth,
  height: node.offsetHeight,
});

function unitVariant(card: string, unit: HTMLElement) {
  const key = unit.dataset.dmsWorkshopRow ?? unit.dataset.dmsDesignVariant;
  return cardById(card)?.family?.variants.find(
    (entry) => atomKey(entry.atom, entry.variant) === key,
  );
}

interface CardFound {
  reach: CardReach | undefined;
  found: HTMLElement[];
}

/** The named compositions of the project's card: each is reached whole, as a card of its own, never by a pad around one of its atoms. */
export const COMPOSITION_UNITS = "[data-dms-project-composition]";

function unitsReach(
  body: HTMLElement,
  units: readonly HTMLElement[],
  isReached: (unit: HTMLElement) => boolean,
): CardFound {
  const marked = units.map((unit) => ({ unit, isReached: isReached(unit) }));
  return {
    reach: unitReach(
      marked.map((entry) => ({
        rect: rectIn(entry.unit, body),
        isReached: entry.isReached,
      })),
    ),
    found: marked.filter((entry) => entry.isReached).map(({ unit }) => unit),
  };
}

function reachIn(card: HTMLElement, test: ReachTest): CardFound {
  const id = card.dataset.dmsComponentCard ?? "";
  const body = card.querySelector<HTMLElement>(
    "[data-dms-component-card-body]",
  );
  if (!body) return { reach: undefined, found: [] };
  const variants = [...card.querySelectorAll<HTMLElement>(VARIANT_UNITS)];
  if (variants.length) {
    return unitsReach(body, variants, (unit) => {
      const sample = unitVariant(id, unit);
      return !!sample && test(sample.atom, sample.variant);
    });
  }
  const compositions = [
    ...card.querySelectorAll<HTMLElement>(COMPOSITION_UNITS),
  ];
  if (compositions.length) {
    return unitsReach(body, compositions, (unit) =>
      markedAtoms(unit).some((element) => isReachedInstance(element, test)),
    );
  }
  const found = markedAtoms(body).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && isReachedInstance(element, test),
  );
  const pads = found.map((element) => ({
    ...rectIn(element, body),
    radius: getComputedStyle(element).borderRadius,
  }));
  return { reach: pads.length ? { kind: "pads", pads } : undefined, found };
}

/** Every row of an atom card, every named composition and every instance elsewhere a change would reach, card by card. */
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
