import type { MockupVersionSummary } from "./mockupVersions";

/** What the graph column of one row of the history draws. */
export interface MockupVersionGraphRow {
  /** The lane the version's dot sits in; lane 0 is the oldest version's. */
  lane: number;
  /** The lanes with a line from the top of the row to the dot's height. */
  above: readonly number[];
  /** The lanes with a line from the dot's height to the bottom of the row. */
  below: readonly number[];
  /** The lanes that branch off the dot's lane at this row, drawn as a bend toward the dot. */
  forks: readonly number[];
  /** The version it was made from, when that is not the version just before it. */
  from?: number;
}

/** The rows of a history by version number, and how many lanes they use. */
export interface MockupVersionGraph {
  lanes: number;
  rows: ReadonlyMap<number, MockupVersionGraphRow>;
}

interface Lane {
  /** The row of its newest version. */
  top: number;
  /** The row its line ends at: its oldest version's, or the version it branched off. */
  bottom: number;
  /** The version a later version of it continues from. */
  tip: number;
}

/**
 * Lays `versions`, newest first, out as the lanes of a git graph. A version
 * continues the lane of the version it was made from while that version is
 * the newest of its lane; otherwise it starts a lane of its own, which
 * branches off the row of that version.
 */
export function layoutVersionGraph(
  versions: readonly MockupVersionSummary[],
): MockupVersionGraph {
  const rowOf = new Map(versions.map(({ seq }, index) => [seq, index]));
  const laneOf = new Map<number, number>();
  const lanes: Lane[] = [];
  const forks = new Map<number, number[]>();
  for (let index = versions.length - 1; index >= 0; index -= 1) {
    const { seq, parent } = versions[index];
    const from = parent ?? versions[index + 1]?.seq;
    const parentLane = from === undefined ? undefined : laneOf.get(from);
    const parentRow = from === undefined ? undefined : rowOf.get(from);
    if (
      parentLane !== undefined &&
      from !== undefined &&
      lanes[parentLane].tip === from
    ) {
      laneOf.set(seq, parentLane);
      Object.assign(lanes[parentLane], { top: index, tip: seq });
      continue;
    }
    laneOf.set(seq, lanes.length);
    lanes.push({ top: index, bottom: parentRow ?? index, tip: seq });
    if (parentLane !== undefined && parentRow !== undefined) {
      forks.set(parentRow, [...(forks.get(parentRow) ?? []), lanes.length - 1]);
    }
  }
  const rows = new Map<number, MockupVersionGraphRow>();
  versions.forEach(({ seq, parent }, index) => {
    const spans = (test: (lane: Lane) => boolean) =>
      lanes.flatMap((lane, at) => (test(lane) ? [at] : []));
    const before = versions[index + 1]?.seq;
    rows.set(seq, {
      lane: laneOf.get(seq) ?? 0,
      above: spans((lane) => index > lane.top && index <= lane.bottom),
      below: spans((lane) => index >= lane.top && index < lane.bottom),
      forks: forks.get(index) ?? [],
      ...(parent !== undefined && parent !== before && { from: parent }),
    });
  });
  return { lanes: lanes.length, rows };
}
