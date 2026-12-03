import { describe, expect, it } from "vitest";
import { unitReach } from "../layers/dms-ui/app/entries/utils/canvasReach";

const row = (y: number, isReached: boolean) => ({
  rect: { x: 12, y, width: 616, height: 52 },
  isReached,
});

const figure = (x: number, y: number, isReached: boolean) => ({
  rect: { x, y, width: 120, height: 70 },
  isReached,
});

describe("what a change reaches in an atom card", () => {
  it("draws a run of reached rows as one band from the first's top to the last's bottom (fails when each row gets its own mark, whose edges meet and double up)", () => {
    expect(
      unitReach([
        row(40, true),
        row(92, true),
        row(144, false),
        row(196, false),
      ]),
    ).toEqual({
      kind: "bands",
      bands: [{ x: 12, y: 40, width: 616, height: 104 }],
    });
  });

  it("splits the band at a row the change leaves alone (fails when a band covers a row it does not reach)", () => {
    expect(
      unitReach([
        row(40, true),
        row(92, false),
        row(144, true),
        row(196, false),
      ]),
    ).toEqual({
      kind: "bands",
      bands: [
        { x: 12, y: 40, width: 616, height: 52 },
        { x: 12, y: 144, width: 616, height: 52 },
      ],
    });
  });

  it("tints the card itself when every row is reached, and nothing when none is (fails when a card reached whole draws a band per row)", () => {
    expect(unitReach([row(40, true), row(92, true)])).toEqual({ kind: "card" });
    expect(unitReach([row(40, false), row(92, false)])).toBeUndefined();
  });

  it("joins neighbouring figures of a line across the grid's gap, and keeps a figure of the next line apart (fails when two reached badges side by side show a gap between their tints)", () => {
    expect(
      unitReach([
        figure(12, 12, true),
        figure(136, 12, true),
        figure(260, 12, false),
        figure(12, 86, true),
        figure(136, 86, false),
      ]),
    ).toEqual({
      kind: "bands",
      bands: [
        { x: 12, y: 12, width: 244, height: 70 },
        { x: 12, y: 86, width: 120, height: 70 },
      ],
    });
  });

  it("bridges the gap between two lines of the same span (fails when a reached column of figures breaks into pieces)", () => {
    expect(
      unitReach([
        figure(12, 12, true),
        figure(12, 86, true),
        figure(12, 160, false),
      ]),
    ).toEqual({
      kind: "bands",
      bands: [{ x: 12, y: 12, width: 120, height: 144 }],
    });
  });

  it("closes the grid's gap between a run's two lines when a series wraps, with no overlap (fails when the wrapped series shows a seam between its bands)", () => {
    expect(
      unitReach([
        figure(0, 0, false),
        figure(124, 0, true),
        figure(248, 0, true),
        figure(0, 74, true),
        figure(124, 74, false),
      ]),
    ).toEqual({
      kind: "bands",
      bands: [
        { x: 124, y: 0, width: 244, height: 74 },
        { x: 0, y: 74, width: 120, height: 70 },
      ],
    });
  });
});
