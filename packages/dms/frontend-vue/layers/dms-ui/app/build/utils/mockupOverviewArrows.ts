import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { MockupLinkState } from "./canvasLinks";
import type { MockupPageState } from "./mockup";
import type { OverviewFrame } from "./mockupOverview";
import { routeArrows } from "./mockupOverviewRoutes";
import type { PageExits } from "./mockupPageExits";

/** What an arrow of the Overview stands for: a link between its pages, else a parent over its sub-page. */
export type OverviewArrowKind = "link" | "parent";

/** The words of the buttons an arrow stands for, and where they sit on it. */
export interface OverviewArrowLabel {
  /** Each button's label as the page writes it: one that starts with `$` is a translation key. */
  texts: readonly string[];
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
export const LABEL_SEPARATOR = " · ";

/** About the size of a label on the screen: its height, and its width per letter and around them. */
const LABEL_SIZE = { height: 22, perLetter: 7, around: 20 } as const;

/** The shortest part of an arrow across the canvas that a label sits on, when there is one: a label is wider than it is high. */
const LABEL_MIN_ACROSS = 600;

/** Where along its part of the arrow a label sits: the middle, else the first place clear of the other labels. */
const LABEL_PLACES = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9] as const;

/** The part of an arrow its label sits on: its longest one across the canvas, else its longest. */
function labelledPart(points: readonly WorldPoint[]) {
  return points
    .slice(1)
    .map((end, index) => {
      const start = points[index] ?? end;
      const across = Math.abs(end.x - start.x);
      const length = across + Math.abs(end.y - start.y);
      return { start, end, length, isWide: across >= LABEL_MIN_ACROSS };
    })
    .sort(
      (a, b) => Number(b.isWide) - Number(a.isWide) || b.length - a.length,
    )[0];
}

/**
 * The middle of the label of each arrow that has one, by the arrow's index:
 * on the arrow and clear of the other labels while it has the room, the
 * shortest arrows, which have the least, first.
 */
function labelSpots(
  routes: readonly (readonly WorldPoint[])[],
  texts: readonly (readonly string[])[],
): Map<number, WorldPoint> {
  const height = LABEL_SIZE.height * ARROW_LABEL_MAX_SCALE;
  const spots = new Map<number, WorldPoint>();
  const placed: { at: WorldPoint; width: number }[] = [];
  const parts = routes.flatMap((points, index) => {
    const part = labelledPart(points);
    const letters = texts[index]?.join(LABEL_SEPARATOR).length ?? 0;
    return part && letters ? [{ ...part, index, letters }] : [];
  });
  for (const { start, end, index, letters } of parts.sort(
    (a, b) => a.length - b.length,
  )) {
    const width =
      (letters * LABEL_SIZE.perLetter + LABEL_SIZE.around) *
      ARROW_LABEL_MAX_SCALE;
    const places = LABEL_PLACES.map((share) => ({
      x: start.x + (end.x - start.x) * share,
      y: start.y + (end.y - start.y) * share,
    }));
    const isClear = (at: WorldPoint) =>
      placed.every(
        (other) =>
          Math.abs(other.at.y - at.y) >= height ||
          Math.abs(other.at.x - at.x) >= (other.width + width) / 2,
      );
    const at = places.find(isClear) ?? places[0] ?? start;
    placed.push({ at, width });
    spots.set(index, at);
  }
  return spots;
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

/**
 * The arrows between the frames laid out, one for each pair of pages that
 * link or nest. It is solid when either links to the other, with a head at
 * each end when both do, else dashed from the parent to its sub-page. A page
 * laid out nowhere, and a link of a page to itself, draw none. `exits` holds
 * the buttons of each page, which name the arrows they make: those that lead
 * the way the arrow runs first.
 */
export function overviewArrows(
  frames: readonly OverviewFrame[],
  pages: readonly LinkedPage[],
  exits?: ReadonlyMap<string, Pick<PageExits, "buttons">>,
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
    exits?.get(from)?.buttons.get(to) ?? [];
  const texts = joined.map(({ from, to }) => [
    ...new Set([...labelsOf(from, to), ...labelsOf(to, from)]),
  ]);
  const routes = routeArrows(frames, joined);
  const spots = labelSpots(routes, texts);
  return joined.map((arrow, index): OverviewArrow => {
    const at = spots.get(index);
    return {
      ...arrow,
      points: routes[index] ?? [],
      ...(at && { label: { texts: texts[index] ?? [], at } }),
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
