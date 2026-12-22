import { isNumber } from "../../../../dms-core/app/utils/type-check";
import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { PreviewRect } from "./blockPreviewMessages";
import { groupBy } from "./groupBy";
import { COLUMN_GAP, ROW_GAP, type OverviewFrame } from "./mockupOverview";

/** The two pages an arrow joins, the way it runs. */
export interface RouteEnds {
  from: string;
  to: string;
}

/** The room between two columns of a row, or beside an outer one, that arrows pass the row by. */
interface Gutter {
  x: number;
  width: number;
}

/** Frames with one top edge. The room under a row, down to the next one, is a corridor that crosses the whole canvas. */
interface Row {
  frames: OverviewFrame[];
  bottom: number;
  gutters: Gutter[];
}

/** A vertical run of a route: past a row, in a lane of its gutter, or straight out of a frame. */
interface Run {
  x: number;
  gutter?: Gutter;
}

/** A route before its lanes are known. */
interface Plan {
  start: WorldPoint;
  end: WorldPoint;
  runs: Run[];
  /** The corridor from each run to the next, named by the row over it. */
  corridors: number[];
}

/** The part of a gutter or a corridor one arrow takes. */
interface Stretch {
  channel: Gutter | number;
  from: number;
  to: number;
}

/** The most room between two lanes side by side in a gutter, and in a corridor, where labels sit. */
const GUTTER_LANE = 48;
const CORRIDOR_LANE = 96;

/** How far under a row the first lane of its corridor runs. */
const FIRST_LANE = 100;

/** The part of a corridor its lanes take: the titles of the next row, and a section's label, take the rest. */
const LANES_SHARE = 0.6;

/**
 * How far from the middle of a frame's edge an arrow leaves it and reaches
 * it, each at a place of its own, so an arrow that leaves never runs over one
 * that arrives.
 */
const PORTS = {
  leaving: { top: 160, bottom: 80 },
  arriving: { top: -80, bottom: -160 },
} as const;

const rightOf = (rect: PreviewRect) => rect.x + rect.width;
const bottomOf = (rect: PreviewRect) => rect.y + rect.height;
const middleOf = (rect: PreviewRect) => rect.x + rect.width / 2;

/** The frames as rows from the top down, the columns that line up from one row to the next sharing their gutters. */
function rowsOf(frames: readonly OverviewFrame[]): Row[] {
  const rows = [...groupBy(frames, ({ rect }) => rect.y)]
    .sort(([top], [other]) => top - other)
    .map(([, row]) => row.sort((a, b) => a.rect.x - b.rect.x));
  const gaps = rows.flatMap((row) =>
    row
      .slice(1)
      .map(({ rect }, index) => rect.x - rightOf(row[index]?.rect ?? rect)),
  );
  const outer = gaps.length ? Math.min(...gaps) : COLUMN_GAP;
  const shared = new Map<number, Gutter>();
  const gutterBetween = (left: number, right: number): Gutter => {
    const x = (left + right) / 2;
    const gutter = shared.get(x) ?? { x, width: right - left };
    shared.set(x, gutter);
    return gutter;
  };
  return rows.map((row) => ({
    frames: row,
    bottom: Math.max(...row.map(({ rect }) => bottomOf(rect))),
    gutters: [
      ...row.map(({ rect }, index) => {
        const before = row[index - 1];
        const left = before ? rightOf(before.rect) : rect.x - outer;
        return gutterBetween(left, rect.x);
      }),
      ...row
        .slice(-1)
        .map(({ rect }) => gutterBetween(rightOf(rect), rightOf(rect) + outer)),
    ],
  }));
}

/** Whether no frame of the row is in the way of an arrow in `gutter`. */
function isOpen({ frames }: Row, { x, width }: Gutter): boolean {
  return frames.every(
    ({ rect }) => rightOf(rect) <= x - width / 2 || rect.x >= x + width / 2,
  );
}

function portOf(
  rect: PreviewRect,
  edge: "top" | "bottom",
  way: keyof typeof PORTS,
): WorldPoint {
  return {
    x: middleOf(rect) + PORTS[way][edge],
    y: edge === "top" ? rect.y : bottomOf(rect),
  };
}

/** The line between a frame and the one right under or over it, in the next row. */
function straight(from: PreviewRect, to: PreviewRect): Plan {
  const x = middleOf(from);
  const isDown = to.y > from.y;
  return {
    start: { x, y: isDown ? bottomOf(from) : from.y },
    end: { x, y: isDown ? to.y : bottomOf(to) },
    runs: [{ x }],
    corridors: [],
  };
}

/** The gutter past `row` that strays least on the way from `x` to `target`: of those that stray as little, the nearest to `x`. */
function gutterPast(
  gutters: readonly Gutter[],
  row: Row,
  x: number,
  target: number,
): Gutter | undefined {
  const strayOf = (gutter: Gutter) =>
    Math.abs(gutter.x - x) + Math.abs(gutter.x - target);
  return gutters
    .filter((gutter) => isOpen(row, gutter))
    .sort(
      (a, b) =>
        strayOf(a) - strayOf(b) || Math.abs(a.x - x) - Math.abs(b.x - x),
    )[0];
}

/** Plans the arrows between the frames of `rows`. */
function plannerOf(rows: readonly Row[]) {
  const gutters = [...new Set(rows.flatMap((row) => row.gutters))];
  const places = new Map(
    rows.flatMap(({ frames }, row) =>
      frames.map(({ id, rect }) => [id, { rect, row }] as const),
    ),
  );

  return ({ from, to }: RouteEnds): Plan | undefined => {
    const first = places.get(from);
    const last = places.get(to);
    if (!first || !last) return undefined;
    const isAligned = middleOf(first.rect) === middleOf(last.rect);
    if (isAligned && Math.abs(first.row - last.row) === 1)
      return straight(first.rect, last.rect);
    const isUp = last.row < first.row;
    const start = portOf(first.rect, isUp ? "top" : "bottom", "leaving");
    const end = portOf(
      last.rect,
      last.row > first.row ? "top" : "bottom",
      "arriving",
    );
    const passed = isUp
      ? rows.slice(last.row + 1, first.row).reverse()
      : rows.slice(first.row + 1, last.row);
    const runs: Run[] = [{ x: start.x }];
    for (const row of passed) {
      const x = runs.at(-1)?.x ?? start.x;
      const gutter = gutterPast(gutters, row, x, end.x);
      if (gutter) runs.push({ x: gutter.x, gutter });
    }
    runs.push({ x: end.x });
    const corridors = runs
      .slice(1)
      .map((_, index) => (isUp ? first.row - 1 - index : first.row + index));
    return withoutDetours({ start, end, runs, corridors });
  };
}

/** The plan with the runs down one gutter past several rows as one, which needs no corridor between them. */
function withoutDetours({ runs, corridors, ...ends }: Plan): Plan {
  const isSame = (index: number) =>
    runs[index]?.gutter !== undefined &&
    runs[index]?.gutter === runs[index - 1]?.gutter;
  return {
    ...ends,
    runs: runs.filter((_, index) => !isSame(index)),
    corridors: corridors.filter((_, index) => !isSame(index + 1)),
  };
}

/** Where each stretch runs, from the middle of its gutter or the top of its corridor: those that share a part of one get a lane each. */
function lanesOf(
  stretches: readonly Stretch[],
  depthOf: (corridor: number) => number,
): Map<Stretch, number> {
  const offsets = new Map<Stretch, number>();
  for (const [channel, group] of groupBy(
    stretches,
    (stretch) => stretch.channel,
  )) {
    const lanes: Stretch[][] = [];
    for (const stretch of group.sort((a, b) => a.from - b.from)) {
      const free = lanes.find((lane) => (lane.at(-1)?.to ?? 0) < stretch.from);
      if (free) free.push(stretch);
      else lanes.push([stretch]);
    }
    const step = isNumber(channel)
      ? Math.min(CORRIDOR_LANE, (depthOf(channel) - FIRST_LANE) / lanes.length)
      : Math.min(GUTTER_LANE, channel.width / (lanes.length + 1));
    const first = isNumber(channel)
      ? FIRST_LANE
      : ((1 - lanes.length) / 2) * step;
    for (const [index, lane] of lanes.entries()) {
      for (const stretch of lane) offsets.set(stretch, first + index * step);
    }
  }
  return offsets;
}

/** The corners of a line, without the points it stops at twice or runs straight through. */
function cornersOf(points: readonly WorldPoint[]): WorldPoint[] {
  const corners: WorldPoint[] = [];
  for (const point of points) {
    const last = corners.at(-1);
    if (last?.x === point.x && last.y === point.y) continue;
    const before = corners.at(-2);
    const isThrough =
      (before?.x === last?.x && last?.x === point.x) ||
      (before?.y === last?.y && last?.y === point.y);
    if (before && isThrough) corners.pop();
    corners.push(point);
  }
  return corners;
}

/**
 * The corners of the arrow between the frames of each pair of `ends`, in
 * their order: none for a pair with a page laid out nowhere. An arrow runs
 * across and down only, crosses no frame, and touches only the two it joins.
 * It goes straight to the frame right under or over its own. Else it runs in
 * the room the rows leave free, the corridors under them and the gutters
 * between their columns, in a lane of its own beside the other arrows there.
 *
 * It holds for frames laid out in rows, each row under the tallest frame of
 * the one before, as every layout of the Overview is.
 */
export function routeArrows(
  frames: readonly OverviewFrame[],
  ends: readonly RouteEnds[],
): WorldPoint[][] {
  const rows = rowsOf(frames);
  const planOf = plannerOf(rows);
  const topOf = (corridor: number) => rows[corridor]?.bottom ?? 0;
  const depthOf = (corridor: number) => {
    const under = rows[corridor + 1]?.frames[0]?.rect.y;
    const room = under === undefined ? ROW_GAP : under - topOf(corridor);
    return room * LANES_SHARE;
  };
  const routes = ends.map((pair) => {
    const plan = planOf(pair);
    if (!plan) return undefined;
    const { runs, corridors } = plan;
    const past = runs.map(({ gutter }, index): Stretch | undefined => {
      const reached = [corridors[index - 1], corridors[index]].flatMap((at) =>
        at === undefined ? [] : [topOf(at), topOf(at) + depthOf(at)],
      );
      return gutter
        ? {
            channel: gutter,
            from: Math.min(...reached),
            to: Math.max(...reached),
          }
        : undefined;
    });
    const across = corridors.map((channel, index): Stretch => {
      const reached = runs.slice(index, index + 2).flatMap(({ x, gutter }) => {
        const reach = (gutter?.width ?? 0) / 2;
        return [x - reach, x + reach];
      });
      return { channel, from: Math.min(...reached), to: Math.max(...reached) };
    });
    return { ...plan, past, across };
  });
  const lanes = lanesOf(
    routes.flatMap((route) =>
      route ? [...route.past.filter((part) => !!part), ...route.across] : [],
    ),
    depthOf,
  );
  const laneOf = (stretch: Stretch | undefined) =>
    (stretch && lanes.get(stretch)) ?? 0;
  return routes.map((route) => {
    if (!route) return [];
    const { runs, past, across, start, end } = route;
    const levels = across.map(
      (stretch, index) => topOf(route.corridors[index] ?? 0) + laneOf(stretch),
    );
    return cornersOf([
      start,
      ...runs.flatMap((run, index) => {
        const x = run.x + laneOf(past[index]);
        return [
          { x, y: levels[index - 1] ?? start.y },
          { x, y: levels[index] ?? end.y },
        ];
      }),
      end,
    ]);
  });
}
