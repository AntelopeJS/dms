import type { ComponentCard as Card } from "../../utils/designComposition";

const COLUMN_GAP = 200;
/** The width of the board's column at the world's origin, which the lanes start after: 68 rem. */
export const BOARD_WIDTH = 68 * 16;
/** The width of one column of cards in each lane; a long lane takes several. */
export const LANE_WIDTH: Record<Card["lane"], number> = {
  atom: 40 * 16,
  molecule: 27 * 16,
  organism: 40 * 16,
  project: (5 * 34 + 4 * 4) * 16,
};
/** How many cards a column of a lane holds before the lane starts another. */
const LANE_ROWS = 8;
/** The room between two columns of one lane. */
export const LANE_COLUMN_GAP = 64;
const LANES: readonly Card["lane"][] = [
  "atom",
  "molecule",
  "organism",
  "project",
];

/**
 * The lanes of the Components canvas, left to right after the board's
 * column: atoms, molecules, organisms, then the project's own. Each lane
 * splits its cards into columns of {@link LANE_ROWS}, the project's lane
 * excepted, and sits {@link COLUMN_GAP} after the one before.
 */
export function laneColumns(list: readonly Card[]) {
  const lanes = LANES.map((lane) => {
    const cards = list.filter((card) => card.lane === lane);
    const across =
      lane === "project" ? 1 : Math.max(1, Math.ceil(cards.length / LANE_ROWS));
    const rows = Math.max(1, Math.ceil(cards.length / across));
    const chunks = Array.from({ length: across }, (_, at) =>
      cards.slice(at * rows, (at + 1) * rows),
    );
    const width = across * LANE_WIDTH[lane] + (across - 1) * LANE_COLUMN_GAP;
    return { lane, cards, chunks, width };
  });
  return lanes.map((entry, index) => ({
    width: entry.width,
    left: lanes
      .slice(0, index)
      .reduce(
        (sum, lane) => sum + lane.width + COLUMN_GAP,
        BOARD_WIDTH + COLUMN_GAP,
      ),
    lanes: [entry],
  }));
}
