import type { PreviewRect } from "./blockPreviewMessages";
import type { ComponentsGraph, GraphNode } from "./componentsGraph";
import { linkPath } from "./designComposition";
import type { CanvasView } from "../../components/flow-canvas/canvasCamera";
import type { ViewportRoom } from "./canvasRoom";
import { framesBounds, type OverviewFrame } from "./mockupOverview";

/** How many steps of links Focus shows each way. */
export type FocusDepth = 1 | 2 | "all";

export const FOCUS_DEPTHS: readonly FocusDepth[] = [1, 2, "all"];

/** The columns each side of the node in focus, the nearest first. */
export interface FocusSides {
  parts: readonly (readonly GraphNode[])[];
  users: readonly (readonly GraphNode[])[];
}

/** One step of the path Focus followed: the node, and the column it was picked in, which Up and Down go through. */
export interface FocusStep {
  id: string;
  siblings?: readonly string[];
}

/** The path Focus followed, and the step it is on. */
export interface FocusPlace {
  trail: readonly FocusStep[];
  at: number;
}

function rings(
  center: string,
  step: (id: string) => readonly GraphNode[],
  depth: FocusDepth,
): GraphNode[][] {
  const columns: GraphNode[][] = [];
  const seen = new Set([center]);
  let frontier = [center];
  while (frontier.length && (depth === "all" || columns.length < depth)) {
    const next = frontier
      .flatMap(step)
      .filter((node) => !seen.has(node.id) && seen.add(node.id));
    if (!next.length) break;
    columns.push(next);
    frontier = next.map((node) => node.id);
  }
  return columns;
}

/** What `center` is made of and what uses it, `depth` steps each way, each node once a side. */
export const focusSides = (
  graph: ComponentsGraph,
  center: string,
  depth: FocusDepth,
): FocusSides => ({
  parts: rings(center, graph.parts, depth),
  users: rings(center, graph.users, depth),
});

export const focusOn = (id: string): FocusPlace => ({
  trail: [{ id }],
  at: 0,
});

export const focusCenter = (place: FocusPlace): string =>
  place.trail[place.at]?.id ?? "";

/** Follows a link to `id`, picked among `siblings`: the history past the step on is dropped. */
export const visit = (
  place: FocusPlace,
  id: string,
  siblings?: readonly string[],
): FocusPlace => ({
  trail: [...place.trail.slice(0, place.at + 1), { id, siblings }],
  at: place.at + 1,
});

/** Moves the history to step `at`, when there is one. */
export const travel = (
  place: FocusPlace,
  at: number,
): FocusPlace | undefined =>
  at >= 0 && at < place.trail.length && at !== place.at
    ? { ...place, at }
    : undefined;

function follow(
  place: FocusPlace,
  links: readonly GraphNode[],
): FocusPlace | undefined {
  const ids = links.map((node) => node.id);
  const back = place.trail[place.at - 1]?.id;
  if (back !== undefined && ids.includes(back)) {
    return travel(place, place.at - 1);
  }
  const [to] = ids;
  return to === undefined ? undefined : visit(place, to, ids);
}

function sibling(place: FocusPlace, by: number): FocusPlace | undefined {
  const step = place.trail[place.at];
  const ids = step?.siblings;
  if (!step || !ids || ids.length < 2) return undefined;
  const index = ids.indexOf(step.id);
  const id = ids[(index + by + ids.length) % ids.length];
  return id === undefined
    ? undefined
    : {
        trail: [...place.trail.slice(0, place.at), { id, siblings: ids }],
        at: place.at,
      };
}

/**
 * Where a key takes Focus: Left and Right follow a link to the parts or the
 * users, back one step of the path when it came that way, else to the
 * first; Up and Down go through the column the node was picked in, on the
 * same step of the path; Alt with Left or Right walks the history. None
 * when the key does not move.
 */
export function focusKey(
  graph: ComponentsGraph,
  place: FocusPlace,
  event: Pick<KeyboardEvent, "key" | "altKey">,
): FocusPlace | undefined {
  const center = focusCenter(place);
  if (event.altKey) {
    if (event.key === "ArrowLeft") return travel(place, place.at - 1);
    if (event.key === "ArrowRight") return travel(place, place.at + 1);
    return undefined;
  }
  switch (event.key) {
    case "ArrowLeft":
      return follow(place, graph.parts(center));
    case "ArrowRight":
      return follow(place, graph.users(center));
    case "ArrowUp":
      return sibling(place, -1);
    case "ArrowDown":
      return sibling(place, 1);
    default:
      return undefined;
  }
}

/** The least zoom Focus frames the node and its nearest columns at: below it they stay readable only at natural size. */
export const FOCUS_FRAME_MIN_ZOOM = 0.5;

/** How Focus shows its node: the zoom, and the point of the content, in its own pixels, that sits in the middle of the view. */
export interface FocusFrame {
  zoom: number;
  x: number;
  y: number;
}

/**
 * Frames the first of `spans` (the node with its nearest columns, then the
 * node with its parts) that fits in `view` at {@link FOCUS_FRAME_MIN_ZOOM}
 * or closer, never past natural size; else the node at natural size in the
 * middle, its top kept in sight when it is taller than the view.
 */
export function focusFrame(
  node: PreviewRect,
  spans: readonly PreviewRect[],
  view: { width: number; height: number },
  padding: number,
): FocusFrame {
  for (const span of spans) {
    const zoom = Math.min(
      1,
      (view.width - padding * 2) / span.width,
      (view.height - padding * 2) / span.height,
    );
    if (zoom >= FOCUS_FRAME_MIN_ZOOM) {
      return {
        zoom,
        x: span.x + span.width / 2,
        y: span.y + span.height / 2,
      };
    }
  }
  return {
    zoom: 1,
    x: node.x + node.width / 2,
    y: node.y + Math.min(node.height, view.height) / 2,
  };
}

/** What Focus tries to frame, in order: every column shown, the nearest ones each side, then the node with its parts. */
export function focusFrameSpans(
  columns: readonly { at: number; rect: PreviewRect }[],
): PreviewRect[] {
  const bounds = (keep: (at: number) => boolean) =>
    framesBounds(
      columns.flatMap(({ at, rect }) =>
        keep(at) ? [{ id: String(at), rect }] : [],
      ),
    );
  return [
    bounds(() => true),
    bounds((at) => Math.abs(at) <= 1),
    bounds((at) => at === -1 || at === 0),
  ].flatMap((span) => (span ? [span] : []));
}

/** The id of the frame of the node in focus, among the frames {@link focusFit} reads. */
export const FOCUS_CENTER_FRAME = "center";

const COLUMN_FRAME = "column:";

/** The id of the frame of the column `at`, among the frames {@link focusFit} reads. */
export const focusColumnFrame = (at: number): string => `${COLUMN_FRAME}${at}`;

/**
 * The camera that shows what {@link focusFrame} frames, in `room`: the zoom,
 * with the frame's middle point in the middle of the room. `frames` are the
 * measurements of Focus's content, the node in focus as
 * {@link FOCUS_CENTER_FRAME} and each column as {@link focusColumnFrame}; none
 * while the node is not measured.
 */
export function focusFit(
  frames: readonly OverviewFrame[],
  room: ViewportRoom,
  padding: number,
): CanvasView | undefined {
  const node = frames.find((entry) => entry.id === FOCUS_CENTER_FRAME);
  if (!node) return undefined;
  const columns = frames.flatMap((entry) =>
    entry.id.startsWith(COLUMN_FRAME)
      ? [{ at: Number(entry.id.slice(COLUMN_FRAME.length)), rect: entry.rect }]
      : [],
  );
  const { zoom, x, y } = focusFrame(
    node.rect,
    focusFrameSpans(columns),
    room,
    padding,
  );
  return {
    x: (room.x ?? 0) + room.width / 2 - x * zoom,
    y: (room.y ?? 0) + room.height / 2 - y * zoom,
    zoom,
  };
}

/** A node Focus shows, by the column it is in: below 0 the parts, 0 the node in focus, above 0 the users. */
export interface FocusSpot {
  id: string;
  at: number;
}

/**
 * Every part-to-whole link between the nodes of `columns`, two of one
 * column included; none across the node in focus, from a part to a user.
 */
export function focusLinks(
  graph: ComponentsGraph,
  columns: readonly { at: number; nodes: readonly GraphNode[] }[],
): { part: FocusSpot; whole: FocusSpot }[] {
  const columnOf = new Map(
    columns.flatMap(({ at, nodes }) => nodes.map((node) => [node.id, at])),
  );
  return [...columnOf].flatMap(([id, at]) =>
    graph.users(id).flatMap((whole) => {
      const wholeAt = columnOf.get(whole.id);
      if (wholeAt === undefined || (at < 0 && wholeAt > 0)) return [];
      return [{ part: { id, at }, whole: { id: whole.id, at: wholeAt } }];
    }),
  );
}

const IN_COLUMN_BEND_PX = 40;

/**
 * The path of a Focus link: between two columns, from the left one's right
 * edge to the right one's left edge; inside the column `side` (below 0 the
 * parts, above 0 the users), a curve out of its outer side.
 */
export function focusLinkPath(
  from: PreviewRect,
  to: PreviewRect,
  side?: number,
): string {
  if (side === undefined) {
    return from.x <= to.x ? linkPath(from, to) : linkPath(to, from);
  }
  const x = side < 0 ? from.x : from.x + from.width;
  const bend = x + (side < 0 ? -IN_COLUMN_BEND_PX : IN_COLUMN_BEND_PX);
  const y1 = from.y + from.height / 2;
  const y2 = to.y + to.height / 2;
  return `M ${x} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x} ${y2}`;
}

/**
 * Focus's keys, as the shortcuts sheet lists them; each id names
 * `dms.mockup.design_system.keys_<id>`.
 */
export const FOCUS_KEYS = [
  { id: "focus_follow", keys: ["←", "→"] },
  { id: "focus_siblings", keys: ["↑", "↓"] },
  { id: "focus_history", keys: ["⌥", "←", "→"] },
  { id: "focus_exit", keys: ["Esc"] },
] as const;
