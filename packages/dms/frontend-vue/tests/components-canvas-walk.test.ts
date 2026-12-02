import { describe, expect, it } from "vitest";
import {
  nextFrame,
  walk,
} from "../layers/dms-ui/app/build/utils/componentsCanvasWalk";
import type { CardFrame } from "../layers/dms-ui/app/build/utils/designComposition";

const cards: CardFrame[] = [
  { id: "a1", rect: { x: 0, y: 0, width: 600, height: 200 } },
  { id: "a2", rect: { x: 0, y: 300, width: 600, height: 200 } },
  { id: "m1", rect: { x: 800, y: 0, width: 400, height: 100 } },
  { id: "m2", rect: { x: 800, y: 280, width: 400, height: 260 } },
];

/** A card's grid of cells, `variant:state`, rows 40 px apart and states 100 px apart from its top left. */
function grid(
  at: { x: number; y: number },
  variants: readonly string[],
  states: readonly string[],
): CardFrame[] {
  return variants.flatMap((variant, row) =>
    states.map((state, column) => ({
      id: `button:${variant}:${state}`,
      rect: {
        x: at.x + 120 + column * 100,
        y: at.y + 30 + row * 40,
        width: 80,
        height: 32,
      },
    })),
  );
}

const CELLS = new Map<string, CardFrame[]>([
  [
    "a1",
    grid(
      { x: 0, y: 0 },
      ["primary", "soft", "ghost"],
      ["rest", "hover", "focus"],
    ),
  ],
  [
    "a2",
    grid({ x: 0, y: 300 }, ["search", "text"], ["rest", "hover", "focus"]),
  ],
]);
const cellsOf = (card: string): CardFrame[] => CELLS.get(card) ?? [];

describe("moving between cards with the arrows", () => {
  it("keeps ↓ in its lane and takes → to the card level with it in the next one (fails when the nearest centre wins whatever the way)", () => {
    expect(nextFrame(cards, "a1", "ArrowDown")).toBe("a2");
    expect(nextFrame(cards, "a2", "ArrowRight")).toBe("m2");
    expect(nextFrame(cards, "m1", "ArrowLeft")).toBe("a1");
    expect(nextFrame(cards, "a1", "ArrowUp")).toBeUndefined();
  });

  it("starts on the first card when none is selected (fails when the first arrow does nothing)", () => {
    expect(nextFrame(cards, undefined, "ArrowRight")).toBe("a1");
  });
});

describe("walking an atom card's grid", () => {
  const from = (cell: string) => ({ card: "a1", cell: `button:${cell}` });
  const step = (
    cell: string,
    key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
  ) => walk({ cards, cellsOf, from: from(cell), key });

  it("takes ↓ to the next variant in the same state and → to the next state of the same variant (fails when an arrow inside a card jumps to another card)", () => {
    expect(step("primary:hover", "ArrowDown")).toEqual(from("soft:hover"));
    expect(step("soft:hover", "ArrowRight")).toEqual(from("soft:focus"));
    expect(step("soft:hover", "ArrowLeft")).toEqual(from("soft:rest"));
    expect(step("soft:hover", "ArrowUp")).toEqual(from("primary:hover"));
  });

  it("goes on past the last row into the card below, on the cell nearest the one it left (fails when it lands on the card itself or on its first cell)", () => {
    expect(step("ghost:focus", "ArrowDown")).toEqual({
      card: "a2",
      cell: "button:search:focus",
    });
  });

  it("goes on past the last state to the next column's card, on the card when it has no cells (fails when the walk stays stuck at the edge of the card)", () => {
    expect(step("primary:focus", "ArrowRight")).toEqual({ card: "m1" });
  });

  it("stays on its cell when nothing lies that way (fails when an arrow at the canvas's edge lets go of the selection)", () => {
    expect(step("primary:rest", "ArrowLeft")).toEqual(from("primary:rest"));
    expect(step("primary:rest", "ArrowUp")).toEqual(from("primary:rest"));
  });

  it("moves from card to card while the focus is on a card (fails when a card-level arrow dives into the cells)", () => {
    expect(
      walk({ cards, cellsOf, from: { card: "a1" }, key: "ArrowDown" }),
    ).toEqual({ card: "a2" });
  });
});
