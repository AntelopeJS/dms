import {
  type FramePoint,
  type PinCanvas,
  pinDropAt,
} from "../utils/mockupPins";
import type { MockupPinOffset } from "../utils/mockupAnnotations";
import type { CustomerComment } from "./customerComments";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";
import { stateOfPageId } from "../utils/mockupPageStates";

/** A comment as `POST /api/mockup/:name/annotations/import` takes it: on its page, and on the block under it when there is one, in the state of the page it was written on. */
export interface ImportedComment {
  id: string;
  text: string;
  page: string;
  offset: MockupPinOffset;
  block?: { path: string; offset: MockupPinOffset };
  state?: string;
  /** When the customer last changed it, on their clock, so an older mail imported last changes nothing. */
  at?: string;
  /** The version the file it was written in shows. */
  version?: number;
  /** The space the file it was written in was exported for. */
  space?: string;
}

/** What the import answers: what became of each comment and answer, by its id. `answered` are the answers added to a conversation, `missing` the comments on a page the mockup no longer has and the answers on a comment it no longer has. */
export interface ImportAnswer {
  added: string[];
  updated: string[];
  answered: string[];
  unchanged: string[];
  missing: string[];
}

const NOWHERE = { x: 0, y: 0 } as const;

/**
 * Where a comment lands now, among the pages of `canvases`: the file holds no
 * block, so the one under its point is found in the page as the Studio draws
 * it. A comment on a state of a page is a comment on the page, in that state.
 */
export function importedComment(
  { id, page: drawn, x, y, text, at, version, space }: CustomerComment,
  canvases: readonly PinCanvas[],
): ImportedComment {
  const state = stateOfPageId(drawn);
  const page = state?.page ?? drawn;
  const stateAndTime = {
    ...(state && { state: state.state }),
    ...(at && { at }),
    ...(version !== undefined && { version }),
    ...(space !== undefined && { space }),
  };
  const canvas = canvases.find((entry) => entry.page.id === page);
  if (!canvas) return { id, text, page, offset: NOWHERE, ...stateAndTime };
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
    ...stateAndTime,
  };
}
