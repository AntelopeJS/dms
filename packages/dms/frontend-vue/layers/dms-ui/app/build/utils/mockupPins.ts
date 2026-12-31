import type { PreviewBlockRect, PreviewRect } from "./blockPreviewMessages";
import { containsPoint } from "./blockPreviewRects";
import { layoutPathFor, specPointerFor, type MockupPageState } from "./mockup";
import type {
  MockupAnnotation,
  MockupPinOffset,
  MockupPinPlace,
} from "./mockupAnnotations";
import {
  CUSTOM_PAGE_SKETCH,
  type MockupSketchStates,
} from "./mockupSketchStates";

/** A point in the preview frame's document, in CSS pixels. */
export interface FramePoint {
  x: number;
  y: number;
}

/** A point of one page of the mockup: the page, and the point of its frame's document. */
export interface PagePoint {
  page: string;
  point: FramePoint;
}

/** What pin geometry reads of a page on screen. */
export interface PinCanvas {
  /** Where the page is drawn, when the screen draws it more than once, as the steps of a flow do; its page's id otherwise. */
  id?: string;
  page: Pick<MockupPageState, "id" | "paths" | "states">;
  /** Where each block sits, by layout path, as the preview reports it. */
  blocks: readonly PreviewBlockRect[];
  /** The size of the preview frame's document. */
  width: number;
  height: number;
  /** How tall the page is in the Overview, when the frame is stretched past it to fill the window: a pin on the page itself is measured against it, so both views show it at one point. */
  pageHeight?: number;
  /** The state each sketch of the page draws, by spec pointer; a pin on one of them, or on a custom page, remembers it. */
  states?: MockupSketchStates;
  /** The state the page is drawn in, which a pin remembers when no sketch under it draws one of its own. */
  pageState?: string;
  /** Shows only the notes pinned in `pageState`, the page's own state when unset: a step of a flow, which draws one state of its page. */
  isOneState?: boolean;
}

/** A pointer to a block of a page's own tree: a block a state adds, or its window holds, is not one, and a pin on it is a pin on the page. */
const PAGE_BLOCK_POINTER = /^\/pages\/\d+\/tree\//;

/**
 * Where a pin shows: at a point of a page on screen, in the tray of
 * comments without a block, or nowhere here (another page, or a block the
 * preview does not draw).
 */
export type PinSpot =
  | { kind: "canvas"; point: FramePoint }
  | { kind: "tray" }
  | { kind: "elsewhere" };

/** Where a drop lands: the place it pins a note at, and the block's box when it is on one. */
export interface PinDrop {
  place: MockupPinPlace;
  block?: PreviewRect;
}

const LAYOUT_SEPARATOR = ".";

function clampFraction(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function pointIn(rect: PreviewRect, offset: MockupPinOffset): FramePoint {
  return {
    x: rect.x + offset.x * rect.width,
    y: rect.y + offset.y * rect.height,
  };
}

function offsetIn(rect: PreviewRect, point: FramePoint): MockupPinOffset {
  return {
    x: clampFraction((point.x - rect.x) / rect.width),
    y: clampFraction((point.y - rect.y) / rect.height),
  };
}

function frameRect({ width, height }: PinCanvas): PreviewRect {
  return { x: 0, y: 0, width, height };
}

function pageRect(canvas: PinCanvas): PreviewRect {
  const { pageHeight = canvas.height } = canvas;
  return { ...frameRect(canvas), height: pageHeight };
}

function depthOf(layoutPath: string): number {
  return layoutPath.split(LAYOUT_SEPARATOR).length;
}

/** Whether the page drawn on `canvas` holds `note`: a note on that page, or on a block the page draws for another spec page merged into it. */
export function holdsNote(
  note: Pick<MockupAnnotation, "page" | "path">,
  canvas: Pick<PinCanvas, "page">,
): boolean {
  if (note.page === canvas.page.id) return true;
  return (
    note.path !== undefined &&
    layoutPathFor(canvas.page, note.path) !== undefined
  );
}

/**
 * The state of `page` a note was pinned in: none on the page's own state,
 * or on the state of a sketch that is no state of the page.
 */
export function notePageState(
  note: Pick<MockupAnnotation, "state">,
  page: Pick<MockupPageState, "states">,
): string | undefined {
  const name = note.state;
  return page.states?.some((state) => state.name === name) ? name : undefined;
}

/** Whether `canvas` shows `note`: it holds it, in the state it draws when it keeps to one. */
export function showsNote(
  note: Pick<MockupAnnotation, "page" | "path" | "state">,
  canvas: Pick<PinCanvas, "page" | "pageState" | "isOneState">,
): boolean {
  return (
    holdsNote(note, canvas) &&
    (!canvas.isOneState ||
      notePageState(note, canvas.page) === canvas.pageState)
  );
}

/** Where `note` shows on `canvas`. */
export function pinSpot(
  note: Pick<MockupAnnotation, "page" | "path" | "offset">,
  canvas: PinCanvas,
): PinSpot {
  if (note.page === undefined) return { kind: "tray" };
  if (!holdsNote(note, canvas)) return { kind: "elsewhere" };
  if (note.path === undefined) {
    return { kind: "canvas", point: pointIn(pageRect(canvas), note.offset) };
  }
  const layoutPath = layoutPathFor(canvas.page, note.path);
  const block = canvas.blocks.find((entry) => entry.path === layoutPath);
  return block
    ? { kind: "canvas", point: pointIn(block.rect, note.offset) }
    : { kind: "elsewhere" };
}

/**
 * What a pin dropped at `point` is on: the innermost block of the spec under
 * it, at the point's offset in that block's box, else the page itself.
 */
export function pinDropAt(point: FramePoint, canvas: PinCanvas): PinDrop {
  const under = canvas.blocks
    .flatMap(({ path, rect }) => {
      const pointer = specPointerFor(canvas.page, path);
      return pointer !== undefined &&
        PAGE_BLOCK_POINTER.test(pointer) &&
        containsPoint(rect, point)
        ? [{ pointer, rect, depth: depthOf(path) }]
        : [];
    })
    .sort(
      (left, right) =>
        right.depth - left.depth ||
        left.rect.width * left.rect.height -
          right.rect.width * right.rect.height,
    )[0];
  if (!under) {
    const state = canvas.states?.get(CUSTOM_PAGE_SKETCH) ?? canvas.pageState;
    return {
      place: {
        page: canvas.page.id,
        offset: offsetIn(pageRect(canvas), point),
        ...(state !== undefined && { state }),
      },
    };
  }
  const state = canvas.states?.get(under.pointer) ?? canvas.pageState;
  return {
    place: {
      page: canvas.page.id,
      path: under.pointer,
      offset: offsetIn(under.rect, point),
      ...(state !== undefined && { state }),
    },
    block: under.rect,
  };
}

/** Whether `point` is on the page drawn on `canvas`. */
export function isOnCanvas(point: FramePoint, canvas: PinCanvas): boolean {
  return containsPoint(frameRect(canvas), point);
}
