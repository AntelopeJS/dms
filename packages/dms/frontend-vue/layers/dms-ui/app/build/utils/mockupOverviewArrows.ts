import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { MockupLinkState } from "./canvasLinks";
import type { MockupPageState } from "./mockup";
import type { OverviewFrame } from "./mockupOverview";
import { routeArrows, type ArrowRoute } from "./mockupOverviewRoutes";
import type { PageExits } from "./mockupPageExits";

/** What an arrow of the Overview stands for: a link between its pages, else a parent over its sub-page. */
export type OverviewArrowKind = "link" | "parent";

/** The words of the buttons an arrow stands for, and where they sit on it. */
export interface OverviewArrowLabel {
  text: string;
  /** The middle of the label, on the arrow, in the frames' own pixels. */
  at: WorldPoint;
}

/**
 * The one arrow between two pages. It runs from `from` to `to`, with a head
 * at each end when the pages link both ways.
 */
export interface OverviewArrow {
  from: string;
  to: string;
  /** `link` when either page links to the other, drawn solid; `parent` when `from` is only the parent of `to`, drawn dashed. */
  kind: OverviewArrowKind;
  isTwoWay: boolean;
  /** Its corners in the frames' own pixels, end to end: it runs across and down only, around every other frame. */
  points: readonly WorldPoint[];
  /** The buttons of either page that open the other; none when only a row's click, a tile or a parent joins them. */
  label?: OverviewArrowLabel;
}

/** The SVG path through the corners of an arrow. */
export function arrowPath(points: readonly WorldPoint[]): string {
  return points
    .map(({ x, y }, index) => `${index ? "L" : "M"} ${x} ${y}`)
    .join(" ");
}

/** The most a label is enlarged on the canvas to keep its size on the screen: past it, it would reach the frames over and under its arrow. */
export const ARROW_LABEL_MAX_SCALE = 8;

/** Between the labels of two buttons one arrow stands for. */
const LABEL_SEPARATOR = " · ";

/** About the size of a label on the screen: its height, and its width per letter and around them. */
const LABEL_SIZE = { height: 22, perLetter: 7, around: 20 } as const;

/** Where along a part of the arrow a label sits: the middle, else the nearest place to it clear of the other labels. */
const LABEL_PLACES = Array.from(
  { length: 19 },
  (_, index) => 0.5 + (index % 2 ? 0.05 : -0.05) * Math.ceil(index / 2),
);

/** A label to place: its width on the canvas, and the places for its middle, best first. */
interface LabelToPlace {
  index: number;
  width: number;
  places: readonly WorldPoint[];
}

/** The most often the labels are placed again to find one that has no clear place some room. */
const LABEL_TRIES = 5;

/** Puts each label in turn at its first place clear of the ones before it; `stuck` holds those that have none, which take their first place. */
function placeLabels(labels: readonly LabelToPlace[]) {
  const spots = new Map<LabelToPlace, WorldPoint>();
  const stuck: LabelToPlace[] = [];
  const height = LABEL_SIZE.height * ARROW_LABEL_MAX_SCALE;
  for (const label of labels) {
    const clear = label.places.find((at) =>
      [...spots].every(
        ([{ width }, other]) =>
          Math.abs(other.y - at.y) >= height ||
          Math.abs(other.x - at.x) >= (width + label.width) / 2,
      ),
    );
    const at = clear ?? label.places[0];
    if (at) spots.set(label, at);
    if (!clear) stuck.push(label);
  }
  return { spots, stuck };
}

/**
 * The middle of the label of each arrow that has one, by the arrow's index:
 * on the arrow, and clear of the other labels while there is room. A label
 * that finds no clear place goes first the next time round.
 */
function labelSpots(
  routes: readonly ArrowRoute[],
  texts: readonly string[],
): Map<number, WorldPoint> {
  let labels = routes.flatMap(({ open }, index): LabelToPlace[] => {
    const letters = texts[index]?.length ?? 0;
    if (!letters) return [];
    const width =
      (letters * LABEL_SIZE.perLetter + LABEL_SIZE.around) *
      ARROW_LABEL_MAX_SCALE;
    const places = open.flatMap(({ start, end }) =>
      LABEL_PLACES.map((share) => ({
        x: start.x + (end.x - start.x) * share,
        y: start.y + (end.y - start.y) * share,
      })),
    );
    return [{ index, width, places }];
  });
  let placed = placeLabels(labels);
  for (let tries = 1; placed.stuck.length && tries < LABEL_TRIES; tries++) {
    const first = new Set(placed.stuck);
    labels = [...first, ...labels.filter((label) => !first.has(label))];
    placed = placeLabels(labels);
  }
  return new Map([...placed.spots].map(([{ index }, at]) => [index, at]));
}

/** What the arrows of a pair of pages hold: which way each link goes, and whether one page is the other's parent. */
interface Pair {
  first: string;
  second: string;
  firstLinksSecond: boolean;
  secondLinksFirst: boolean;
  parent?: string;
}

/** A page as its arrows read it. */
export type LinkedPage = Pick<MockupPageState, "id" | "links" | "parent">;

/** What names the arrows. */
export interface ArrowNames {
  /** The buttons of each page, by its id. */
  exits?: ReadonlyMap<string, Pick<PageExits, "buttons">>;
  /** Reads a button's label in the reader's language: one that starts with `$` is a translation key. */
  localize?: (label: string) => string;
}

/**
 * The arrows between the frames laid out, one for each pair of pages that
 * link or nest. It is solid when either links to the other, with a head at
 * each end when both do, else dashed from the parent to its sub-page. A page
 * laid out nowhere, and a link of a page to itself, draw none. The buttons of
 * the pages name the arrows they make: those that lead the way the arrow runs
 * first.
 */
export function overviewArrows(
  frames: readonly OverviewFrame[],
  pages: readonly LinkedPage[],
  { exits, localize }: ArrowNames = {},
): OverviewArrow[] {
  const laidOut = new Set(frames.map((frame) => frame.id));
  const pairs = new Map<string, Pair>();
  const pairOf = (a: string, b: string): Pair | undefined => {
    if (a === b || !laidOut.has(a) || !laidOut.has(b)) return undefined;
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    const known = pairs.get(key);
    if (known) return known;
    const created = {
      first: a,
      second: b,
      firstLinksSecond: false,
      secondLinksFirst: false,
    };
    pairs.set(key, created);
    return created;
  };
  for (const page of pages) {
    const parent = page.parent;
    const nested = parent === undefined ? undefined : pairOf(parent, page.id);
    if (nested) nested.parent = parent;
    for (const target of page.links ?? []) {
      const pair = pairOf(page.id, target);
      if (!pair) continue;
      if (pair.first === page.id) pair.firstLinksSecond = true;
      else pair.secondLinksFirst = true;
    }
  }
  const joined = [...pairs.values()].map((pair) => {
    const isLink = pair.firstLinksSecond || pair.secondLinksFirst;
    const isBackward = isLink
      ? pair.secondLinksFirst && !pair.firstLinksSecond
      : pair.parent === pair.second;
    const [from, to] = isBackward
      ? [pair.second, pair.first]
      : [pair.first, pair.second];
    return {
      from,
      to,
      kind: isLink ? ("link" as const) : ("parent" as const),
      isTwoWay: pair.firstLinksSecond && pair.secondLinksFirst,
    };
  });
  const labelsOf = (from: string, to: string) =>
    (exits?.get(from)?.buttons.get(to) ?? []).map((label) =>
      localize ? localize(label) : label,
    );
  const texts = joined.map(({ from, to }) =>
    [...new Set([...labelsOf(from, to), ...labelsOf(to, from)])].join(
      LABEL_SEPARATOR,
    ),
  );
  const routes = routeArrows(frames, joined);
  const spots = labelSpots(routes, texts);
  return joined.map((arrow, index): OverviewArrow => {
    const at = spots.get(index);
    return {
      ...arrow,
      points: routes[index]?.points ?? [],
      ...(at && { label: { text: texts[index] ?? "", at } }),
    };
  });
}

/**
 * What isolating `page` keeps on the Overview: the page and the pages at the
 * other end of its arrows, whichever way they run.
 */
export function isolatedPages(
  arrows: readonly OverviewArrow[],
  page: string,
): ReadonlySet<string> {
  const kept = new Set([page]);
  for (const arrow of arrows) {
    if (arrow.from === page) kept.add(arrow.to);
    if (arrow.to === page) kept.add(arrow.from);
  }
  return kept;
}

/** An arrow of the Overview with how it is drawn. */
export interface ShownArrow extends OverviewArrow {
  state: MockupLinkState;
}

/**
 * Every arrow of the Overview, each with its state for the page `picked`:
 * lit when it touches it, faded when it does not, at rest while no page is
 * picked. The lit ones come last, so they are drawn over the others.
 */
export function shownArrows(
  arrows: readonly OverviewArrow[],
  picked: string | undefined,
): ShownArrow[] {
  const stateOf = (arrow: OverviewArrow): MockupLinkState => {
    if (picked === undefined) return "rest";
    return arrow.from === picked || arrow.to === picked ? "lit" : "faded";
  };
  const shown = arrows.map((arrow) => ({ ...arrow, state: stateOf(arrow) }));
  return [
    ...shown.filter((arrow) => arrow.state !== "lit"),
    ...shown.filter((arrow) => arrow.state === "lit"),
  ];
}
