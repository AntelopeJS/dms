import type { PreviewRect } from "./blockPreviewMessages";
import type { CardFrame } from "./designComposition";

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

const ARROW_KEYS: readonly string[] = [
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
];

export const isArrowKey = (key: string): key is ArrowKey =>
  ARROW_KEYS.includes(key);

/** Where the keyboard is on the Components canvas: a card, or one cell of an atom card, `atom:variant:state`. */
export interface CanvasSpot {
  card: string;
  cell?: string;
}

const centre = (rect: PreviewRect) => ({
  x: rect.x + rect.width / 2,
  y: rect.y + rect.height / 2,
});

/** Whether two rects share some of their width: cards of one lane, cells of one column, do. */
const sameColumn = (a: PreviewRect, b: PreviewRect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width;

/**
 * The frame an arrow key moves to from `from`, among cards or among the cells
 * of one card. ↑ and ↓ stay in the column and take the next frame that way;
 * ← and → go to the next column that way and land on its frame nearest in
 * height, the distance across counting twice the distance along. None when
 * nothing lies that way; the first frame when nothing is selected.
 */
export function nextFrame(
  frames: readonly CardFrame[],
  from: string | undefined,
  key: ArrowKey,
): string | undefined {
  const origin = frames.find((frame) => frame.id === from);
  if (!origin) return frames[0]?.id;
  const o = centre(origin.rect);
  const isVertical = key === "ArrowUp" || key === "ArrowDown";
  const sign = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
  const scored = frames.flatMap((frame) => {
    if (frame.id === origin.id) return [];
    if (sameColumn(frame.rect, origin.rect) !== isVertical) return [];
    const c = centre(frame.rect);
    const along = (isVertical ? c.y - o.y : c.x - o.x) * sign;
    const across = Math.abs(isVertical ? c.x - o.x : c.y - o.y);
    return along > 1 ? [{ id: frame.id, score: along + across * 2 }] : [];
  });
  return scored.sort((a, b) => a.score - b.score)[0]?.id;
}

/** The frame whose centre is nearest `rect`'s: where a walk enters the next card. */
function nearest(
  frames: readonly CardFrame[],
  rect: PreviewRect,
): string | undefined {
  const o = centre(rect);
  const distance = (frame: CardFrame) => {
    const c = centre(frame.rect);
    return Math.hypot(c.x - o.x, c.y - o.y);
  };
  return [...frames].sort((a, b) => distance(a) - distance(b))[0]?.id;
}

/**
 * Where an arrow key takes the keyboard. Inside an atom card it walks the
 * card's grid: ↑ and ↓ between variants, ← and → between states. Past the
 * card's edge it goes on to the next card that way, on its cell nearest the
 * one it left, or on the card itself when that card has no cells. From a card
 * it goes to the next card. It stays put when nothing lies that way.
 */
export function walk(options: {
  cards: readonly CardFrame[];
  /** The cells of a card, in the canvas's pixels: none for a card that is not an atom's. */
  cellsOf: (card: string) => readonly CardFrame[];
  from: CanvasSpot | undefined;
  key: ArrowKey;
}): CanvasSpot | undefined {
  const { cards, cellsOf, from, key } = options;
  if (!from?.cell) {
    const card = nextFrame(cards, from?.card, key);
    return card ? { card } : from;
  }
  const own = cellsOf(from.card);
  const inside = nextFrame(own, from.cell, key);
  if (inside) return { card: from.card, cell: inside };
  const card = nextFrame(cards, from.card, key);
  const left = own.find((frame) => frame.id === from.cell);
  if (!card || !left) return from;
  const cell = nearest(cellsOf(card), left.rect);
  return cell ? { card, cell } : { card };
}

/**
 * The Components canvas's keys, as its hint and the shortcuts sheet list
 * them; each id names `dms.mockup.design_system.keys_<id>`.
 */
export const COMPONENTS_CANVAS_KEYS = [
  { id: "walk", keys: ["←", "↑", "↓", "→"] },
  { id: "enter", keys: ["↵"] },
  { id: "climb", keys: ["Esc"] },
  { id: "zoom", keys: ["⌘"] },
] as const;
