import {
  type FramePoint,
  type PinCanvas,
  pinDropAt,
} from "../utils/mockupPins";
import type { MockupPinOffset } from "../utils/mockupAnnotations";
import type { CustomerComment } from "./customerComments";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";

/** A comment as `POST /api/mockup/:name/annotations/import` takes it: on its page, and on the block under it when there is one. */
export interface ImportedComment {
  id: string;
  text: string;
  page: string;
  offset: MockupPinOffset;
  block?: { path: string; offset: MockupPinOffset };
}

/** What the import answers: what became of each comment, by its id. `missing` are on a page the mockup no longer has. */
export interface ImportAnswer {
  added: string[];
  updated: string[];
  unchanged: string[];
  missing: string[];
}

const NOWHERE = { x: 0, y: 0 } as const;

/** Where a comment lands now, among the pages of `canvases`: the file holds no block, so the one under its point is found in the page as the Studio draws it. */
export function importedComment(
  { id, page, x, y, text }: CustomerComment,
  canvases: readonly PinCanvas[],
): ImportedComment {
  const canvas = canvases.find((entry) => entry.page.id === page);
  if (!canvas) return { id, text, page, offset: NOWHERE };
  const point: FramePoint = {
    x: (x / OVERVIEW_FRAME_WIDTH) * canvas.width,
    y,
  };
  const onPage = pinDropAt(point, { ...canvas, blocks: [] }).place;
  const { place } = pinDropAt(point, canvas);
  return {
    id,
    text,
    page,
    offset: onPage.offset,
    ...(place.path !== undefined && {
      block: { path: place.path, offset: place.offset },
    }),
  };
}
