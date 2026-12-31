import {
  toWorld,
  zoomPercent,
  type CanvasView,
  type ViewportPoint,
  type ViewportSize,
} from "../../components/flow-canvas/canvasCamera";
import type { PreviewRect } from "./blockPreviewMessages";
import { containsPoint } from "./blockPreviewRects";
import { roomOf, type CanvasCover, type ViewportRoom } from "./canvasRoom";
import { MOCKUP_WIDTHS } from "./mockup";
import type { OverviewArrow } from "./mockupOverviewArrows";
import type { PagePoint } from "./mockupPins";

/** The width every page is drawn at in the overview: the desktop frame's. */
export const OVERVIEW_FRAME_WIDTH = MOCKUP_WIDTHS.desktop;

/** The least height a page is drawn at in the overview, a desktop window's: a short page still fills a screen. */
export const OVERVIEW_MIN_HEIGHT = 800;

/** The most pages a row holds: past it, the pages wrap into rows of even length. */
export const OVERVIEW_MAX_COLUMNS = 8;

/** The space between two frames of a row, in the frames' own pixels. */
export const COLUMN_GAP = 160;

/** The room under a row that the arrows run across in, with their labels. */
export const ARROWS_ROOM = 440;

/** The room over a row that the titles of its frames take. */
export const TITLES_ROOM = 400;

/** The space between two rows. */
export const ROW_GAP = ARROWS_ROOM + TITLES_ROOM;

/**
 * The least zoom, in the percent the zoom control shows, at which a frame
 * that is only hovered shows its Open button: below it the frames are too
 * small for the button on hover. The picked frame shows Open at every zoom,
 * and a double-click or Enter opens a page at any zoom.
 */
export const OVERVIEW_OPEN_BUTTON_MIN_PERCENT = 40;

/** Whether a frame drawn at `zoom` is large enough to show its Open button on hover. */
export function showsOpenButton(zoom: number): boolean {
  return zoomPercent(zoom) >= OVERVIEW_OPEN_BUTTON_MIN_PERCENT;
}

/**
 * The smallest zoom, in percent, at which the badge under a page with states
 * shows: from farther away, the badges of a row would overlap.
 */
const OVERVIEW_STATE_BADGE_MIN_PERCENT = 12;

/** Whether the frames drawn at `zoom` are large enough to show the badges of their states. */
export function showsStateBadges(zoom: number): boolean {
  return zoomPercent(zoom) >= OVERVIEW_STATE_BADGE_MIN_PERCENT;
}

/** A page of the mockup laid out on the overview's canvas. */
export interface OverviewFrame {
  id: string;
  rect: PreviewRect;
}

/** A page to lay out: its id, and the height its preview reported, when it did. */
export interface OverviewPage {
  id: string;
  height?: number;
}

/** The items in rows of at most `most`, as even as can be. */
export function splitEvenly<Item>(
  items: readonly Item[],
  most: number,
): Item[][] {
  const rows = Math.ceil(items.length / most);
  const length = Math.ceil(items.length / rows);
  return Array.from({ length: rows }, (_, row) =>
    items.slice(row * length, (row + 1) * length),
  );
}

/**
 * Lays the pages out left to right in their order, each at the desktop width
 * and at its height, the least one being {@link OVERVIEW_MIN_HEIGHT}. Past
 * {@link OVERVIEW_MAX_COLUMNS} pages, they wrap into rows of even length,
 * each row starting below the tallest frame of the row above.
 */
export function layoutFrames(pages: readonly OverviewPage[]): OverviewFrame[] {
  const frames: OverviewFrame[] = [];
  let top = 0;
  for (const rowPages of splitEvenly(pages, OVERVIEW_MAX_COLUMNS)) {
    const row = rowPages.map((page, column) => ({
      id: page.id,
      rect: {
        x: column * (OVERVIEW_FRAME_WIDTH + COLUMN_GAP),
        y: top,
        width: OVERVIEW_FRAME_WIDTH,
        height: Math.max(page.height ?? 0, OVERVIEW_MIN_HEIGHT),
      },
    }));
    frames.push(...row);
    top += Math.max(...row.map((frame) => frame.rect.height)) + ROW_GAP;
  }
  return frames;
}

/**
 * Lays out again the page isolated and the pages its arrows reach, in three
 * bands from the top down, the way arrows run down the Overview: the pages
 * that link to it only, the page itself, then the pages it links to, those
 * that link both ways, and its sub-pages. Each band keeps the order of
 * `frames`, is laid out as {@link layoutFrames} does at its frames' height,
 * and is centred on the page's own middle; the bands are {@link ROW_GAP}
 * apart, and an empty band takes no room. The frames come back in the order
 * of `frames`, and only those of the kept pages; none when `frames` lacks
 * the page.
 */
export function layoutIsolation(
  page: string,
  frames: readonly OverviewFrame[],
  arrows: readonly OverviewArrow[],
): OverviewFrame[] {
  if (!frames.some((frame) => frame.id === page)) return [];
  const before = new Set<string>();
  const after = new Set<string>();
  for (const arrow of arrows) {
    if (arrow.from === page) after.add(arrow.to);
    else if (arrow.to === page)
      (arrow.isTwoWay ? after : before).add(arrow.from);
  }
  const band = (ids: ReadonlySet<string>): OverviewPage[] =>
    frames
      .filter((frame) => ids.has(frame.id))
      .map((frame) => ({ id: frame.id, height: frame.rect.height }));
  const bands = [band(before), band(new Set([page])), band(after)];
  const laidBands = bands.map((pages) => layoutFrames(pages));
  const own = framesBounds(laidBands[1] ?? []);
  const axis = own ? own.x + own.width / 2 : 0;
  const laid: OverviewFrame[] = [];
  let top = 0;
  for (const bandFrames of laidBands) {
    const bounds = framesBounds(bandFrames);
    if (!bounds) continue;
    const shift = axis - (bounds.x + bounds.width / 2);
    laid.push(
      ...bandFrames.map(({ id, rect }) => ({
        id,
        rect: { ...rect, x: rect.x + shift, y: rect.y + top },
      })),
    );
    top += bounds.height + ROW_GAP;
  }
  const order = new Map(frames.map((frame, index) => [frame.id, index]));
  return laid.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** What a frame's title takes over it on the screen. */
const FRAME_TITLE_SCREEN_HEIGHT = 28;

/**
 * The factor a frame's title is drawn at on the canvas: its own size on the
 * screen, `1 / zoom`, until that would reach the arrows over it.
 */
export function frameTitleScale(zoom: number): number {
  return Math.min(1 / zoom, TITLES_ROOM / FRAME_TITLE_SCREEN_HEIGHT);
}

/** The space a labelled section's first row takes besides {@link ROW_GAP}, which holds its label over its pages' titles. */
export const SECTION_GAP = 640;

/** What a section's label takes above its first row on the screen: its text, and the clearance that leaves the row's page titles free. */
export const SECTION_LABEL_SCREEN_HEIGHT = 64;

/**
 * The factor a section's label is drawn at on the canvas: its own size on
 * the screen, `1 / zoom`, until that would reach the arrows under the section
 * above.
 */
export function sectionLabelScale(zoom: number): number {
  const room = SECTION_GAP + TITLES_ROOM;
  return Math.min(1 / zoom, room / SECTION_LABEL_SCREEN_HEIGHT);
}

/** A group of pages laid out together, under a label when it has one. */
export interface OverviewSection<Label> {
  /** None for the pages of a mockup without sections, which take no label. */
  label?: Label;
  pages: readonly OverviewPage[];
}

/** A section's label on the canvas: drawn above the first row of its pages, which starts at `x` and `y`. */
export interface OverviewSectionLabel<Label> {
  label: Label;
  x: number;
  y: number;
  /** The most the label takes across. */
  width: number;
  /** The pages laid out under it. */
  pages: string[];
}

export interface OverviewLayout<Label> {
  frames: OverviewFrame[];
  labels: OverviewSectionLabel<Label>[];
}

/**
 * Lays each section out as {@link layoutFrames} lays the pages of a mockup,
 * one below the other in their order, a labelled section further below the
 * one above, so its label clears that section's frames. A section without
 * pages takes no room.
 */
export function layoutSections<Label>(
  sections: readonly OverviewSection<Label>[],
): OverviewLayout<Label> {
  const frames: OverviewFrame[] = [];
  const labels: OverviewSectionLabel<Label>[] = [];
  let top = 0;
  for (const section of sections) {
    if (!section.pages.length) continue;
    if (section.label !== undefined && frames.length) top += SECTION_GAP;
    const laid = layoutFrames(section.pages).map((frame) => ({
      ...frame,
      rect: { ...frame.rect, y: frame.rect.y + top },
    }));
    if (section.label !== undefined)
      labels.push({
        label: section.label,
        x: 0,
        y: top,
        width: OVERVIEW_FRAME_WIDTH * 2,
        pages: laid.map((frame) => frame.id),
      });
    frames.push(...laid);
    const bounds = framesBounds(laid);
    top = (bounds ? bounds.y + bounds.height : top) + ROW_GAP;
  }
  return { frames, labels };
}

/** The box around every frame; undefined without one. */
export function framesBounds(
  frames: readonly OverviewFrame[],
): PreviewRect | undefined {
  if (!frames.length) return undefined;
  const left = Math.min(...frames.map(({ rect }) => rect.x));
  const top = Math.min(...frames.map(({ rect }) => rect.y));
  const right = Math.max(...frames.map(({ rect }) => rect.x + rect.width));
  const bottom = Math.max(...frames.map(({ rect }) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** How many of `rects`, in the world, the camera draws nowhere in the room: a rect cut by an edge is on screen, one under a toolbar is not. */
export function outsideView(
  rects: readonly PreviewRect[],
  camera: CanvasView,
  room: ViewportRoom,
): number {
  const { x = 0, y = 0 } = room;
  const start = toWorld(camera, { x, y });
  const end = toWorld(camera, { x: x + room.width, y: y + room.height });
  return rects.filter(
    (rect) =>
      rect.x + rect.width < start.x ||
      rect.x > end.x ||
      rect.y + rect.height < start.y ||
      rect.y > end.y,
  ).length;
}

/**
 * The camera that shows the whole of `bounds` inside the room, `padding`
 * pixels off each of its edges, centred, never past `maxZoom` (100% unless
 * said), so a single small page is drawn at its real size. It goes below the
 * canvases' least zoom when the pages fit only there, unless `minZoom` holds
 * it there: `bounds` then overflows the room.
 */
export function fitCamera(
  bounds: PreviewRect,
  room: ViewportRoom,
  padding: number,
  maxZoom = 1,
  minZoom = 0,
): CanvasView {
  const { x = 0, y = 0 } = room;
  const width = Math.max(1, room.width - padding * 2);
  const height = Math.max(1, room.height - padding * 2);
  const zoom = Math.max(
    minZoom,
    Math.min(width / bounds.width, height / bounds.height, maxZoom),
  );
  return {
    x: x + room.width / 2 - (bounds.x + bounds.width / 2) * zoom,
    y: y + room.height / 2 - (bounds.y + bounds.height / 2) * zoom,
    zoom,
  };
}

/** What a cover in a corner may keep a fit out of: nothing, its strip down a side, or its strip across the top or the bottom. */
function stripsOf(
  cover: CanvasCover,
  size: ViewportSize,
): (CanvasCover | undefined)[] {
  return [
    undefined,
    { ...cover, y: 0, height: size.height },
    { ...cover, x: 0, width: size.width },
  ];
}

/**
 * The camera that shows the whole of `bounds` clear of `covers`. A cover in a
 * corner takes a strip of the viewport only when a fit without it draws
 * `bounds`, with `margin` around it, under the cover, and it takes the side
 * or the edge that leaves `bounds` the largest.
 */
export function fitClear(
  bounds: PreviewRect,
  size: ViewportSize,
  covers: readonly CanvasCover[],
  {
    padding,
    margin,
    maxZoom,
  }: { padding: number; margin: number; maxZoom?: number },
): CanvasView {
  const fitPast = (kept: readonly CanvasCover[]) =>
    fitCamera(bounds, roomOf(size, kept), padding, maxZoom);
  const corners = covers.filter(({ isCorner }) => isCorner);
  const isClear = ({ x, y, zoom }: CanvasView) => {
    const drawn = {
      x: x + bounds.x * zoom - margin,
      y: y + bounds.y * zoom - margin,
      width: bounds.width * zoom + margin * 2,
      height: bounds.height * zoom + margin * 2,
    };
    return !corners.some((cover) => overlaps(drawn, cover));
  };
  const choices = corners.reduce<CanvasCover[][]>(
    (kept, corner) =>
      kept.flatMap((taken) =>
        stripsOf(corner, size).map((strip) =>
          strip ? [...taken, strip] : taken,
        ),
      ),
    [covers.filter(({ isCorner }) => !isCorner)],
  );
  const clear = choices.map(fitPast).filter(isClear);
  const [first = fitPast(covers), ...others] = clear;
  return others.reduce(
    (best, next) => (next.zoom > best.zoom ? next : best),
    first,
  );
}

function panToShow(
  span: { start: number; length: number },
  room: { from: number; size: number },
  padding: number,
): number {
  const start = span.start - room.from;
  const end = start + span.length;
  if (span.length > room.size - padding * 2 || start < padding) {
    return padding - start;
  }
  if (end > room.size - padding) return room.size - padding - end;
  return 0;
}

/**
 * The camera, at the same zoom, panned the least that shows `rect` in the
 * room with `padding` around it, as a browser scrolls a focused element into
 * view; a rect larger than the room shows from its top left corner.
 */
export function revealCamera(
  camera: CanvasView,
  rect: PreviewRect,
  room: ViewportRoom,
  padding: number,
): CanvasView {
  const { zoom } = camera;
  return {
    x:
      camera.x +
      panToShow(
        { start: camera.x + rect.x * zoom, length: rect.width * zoom },
        { from: room.x ?? 0, size: room.width },
        padding,
      ),
    y:
      camera.y +
      panToShow(
        { start: camera.y + rect.y * zoom, length: rect.height * zoom },
        { from: room.y ?? 0, size: room.height },
        padding,
      ),
    zoom,
  };
}

/** The page under a viewport point, and the point of its frame there; undefined between frames. */
export function pageAt(
  frames: readonly OverviewFrame[],
  camera: CanvasView,
  at: ViewportPoint,
): PagePoint | undefined {
  const world = toWorld(camera, at);
  const frame = frames.find(({ rect }) => containsPoint(rect, world));
  if (!frame) return undefined;
  return {
    page: frame.id,
    point: { x: world.x - frame.rect.x, y: world.y - frame.rect.y },
  };
}

function overlaps(left: PreviewRect, right: PreviewRect): boolean {
  return (
    left.x < right.x + right.width &&
    right.x < left.x + left.width &&
    left.y < right.y + right.height &&
    right.y < left.y + left.height
  );
}

/** How wide a frame is on the screen, at least, for its page to be worth drawing live: a narrower frame is a thumbnail, which its image serves as well. */
export const LIVE_FRAME_MIN_SCREEN_WIDTH = 400;

/** What decides which pages the live slots draw. */
export interface LiveView {
  frames: readonly OverviewFrame[];
  camera: CanvasView;
  viewport: ViewportSize;
  /** The page picked with a click, if any. */
  picked: string | undefined;
  /** Whether the page has no image, or one that is out of date. */
  needsCapture: (page: string) => boolean;
  /** Whether the page has an image, current or out of date. */
  hasImage: (page: string) => boolean;
}

/**
 * The pages to draw live, most wanted first: the picked page; the frames in
 * view, while a frame is at least {@link LIVE_FRAME_MIN_SCREEN_WIDTH} wide on
 * the screen, those with no current image before the others, each group
 * nearest the middle of the view first; then every page in view with no
 * image or an out-of-date one, then every page out of view with no image,
 * each group nearest first: a frame on the screen gets its image before a
 * frame off it, even one nearer the middle. A page in view
 * with no image comes before the pages in view that have one, so a view of
 * more frames than slots still draws and captures each of them. A page out
 * of view keeps its out-of-date image until it comes into view, so a change
 * every page draws, such as the design's, recaptures the pages on the screen
 * first and never all at once. The caller hands slots to the first few.
 */
export function wantedLivePages({
  frames,
  camera,
  viewport,
  picked,
  needsCapture,
  hasImage,
}: LiveView): string[] {
  const width = viewport.width / camera.zoom;
  const height = viewport.height / camera.zoom;
  const { x, y } = toWorld(camera, { x: 0, y: 0 });
  const view = { x, y, width, height };
  const middle = { x: x + width / 2, y: y + height / 2 };
  const distance = ({ rect }: OverviewFrame) =>
    Math.hypot(
      rect.x + rect.width / 2 - middle.x,
      rect.y + rect.height / 2 - middle.y,
    );
  const nearest = [...frames].sort((a, b) => distance(a) - distance(b));
  const isWide =
    OVERVIEW_FRAME_WIDTH * camera.zoom >= LIVE_FRAME_MIN_SCREEN_WIDTH;
  const onScreen = nearest
    .filter(({ rect }) => overlaps(rect, view))
    .map(({ id }) => id);
  const inView = isWide ? onScreen : [];
  const wanted = [
    ...(picked !== undefined && frames.some(({ id }) => id === picked)
      ? [picked]
      : []),
    ...inView.filter(needsCapture),
    ...inView.filter((id) => !needsCapture(id)),
    ...onScreen.filter(needsCapture),
    ...nearest
      .map(({ id }) => id)
      .filter((id) => needsCapture(id) && !hasImage(id)),
  ];
  return [...new Set(wanted)];
}

/**
 * Which page each live slot draws once the view moved. The first `capacity`
 * pages of `wanted` each hold a slot: a page keeps the slot it had, and a page
 * newly wanted takes a free slot, else a new one while there are fewer than
 * `capacity`, else the slot of the page wanted least. A slot is an iframe
 * already loaded, so the next page draws in it without a new one booting.
 */
export function assignSlots(
  slots: readonly (string | undefined)[],
  wanted: readonly string[],
  capacity: number,
): (string | undefined)[] {
  const kept = new Set(wanted.slice(0, capacity));
  const rank = (id: string | undefined) => {
    const index = id === undefined ? -1 : wanted.indexOf(id);
    return index < 0 ? Number.POSITIVE_INFINITY : index;
  };
  const next = [...slots];
  for (const id of kept) {
    if (next.includes(id)) continue;
    const free = next.indexOf(undefined);
    if (free >= 0) next[free] = id;
    else if (next.length < capacity) next.push(id);
    else {
      const spare = next
        .map((held, index) => ({ held, index }))
        .filter(({ held }) => held === undefined || !kept.has(held))
        .sort((left, right) => rank(right.held) - rank(left.held))[0];
      if (spare) next[spare.index] = id;
    }
  }
  return next;
}

/** How far an arrow key pans the canvas, in screen pixels, and how far with Shift held. */
export const ARROW_PAN_PX = 80;
export const ARROW_PAN_FAST_PX = 400;

/** Which way each arrow key moves the canvas: the view moves the arrow's way. */
export const PAN_DIRECTIONS = new Map<string, readonly [number, number]>([
  ["ArrowLeft", [1, 0]],
  ["ArrowRight", [-1, 0]],
  ["ArrowUp", [0, 1]],
  ["ArrowDown", [0, -1]],
]);
