import {
  type FramePoint,
  type PinCanvas,
  pinDropAt,
} from "../utils/mockupPins";
import type { MockupPinOffset } from "../utils/mockupAnnotations";
import type { CustomerComment, CustomerComments } from "./customerComments";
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
  /** The workspace of the staging its author belongs to, on a comment fetched from the staging. */
  workspace?: string;
}

/** What the import answers: what became of each comment and answer, by its id. `answered` are the answers added to a conversation, `missing` the comments on a page the mockup no longer has and the answers on a comment it no longer has, `withdrawn` the comments a fetch from the staging found deleted there. */
export interface ImportAnswer {
  added: string[];
  updated: string[];
  answered: string[];
  unchanged: string[];
  missing: string[];
  withdrawn: string[];
}

/** A comment, reply or answer of the staging, as `GET /api/mockup/:name/staging/feedback` answers it. */
export interface FetchedFeedback {
  workspace: string;
  id: string;
  kind: "comment" | "reply" | "answer";
  text: string;
  at: string;
  version?: number;
  page?: string;
  x?: number;
  y?: number;
  comment?: string;
  question?: number;
}

/** The comments, the answers to the team and the answers to questions an import sends. */
export type CustomerWords = Pick<
  CustomerComments,
  "comments" | "answers" | "questions"
>;

/** The comments, the answers to the team and the answers to questions of a fetch from the staging, as a customer's mail holds them, each with the workspace of its author. */
export function fetchedWords(
  feedback: readonly FetchedFeedback[],
): CustomerWords {
  const comments: CustomerWords["comments"] = [];
  const answers: CustomerWords["answers"] = [];
  const questions: CustomerWords["questions"] = [];
  for (const { workspace, id, kind, text, at, ...on } of feedback) {
    if (kind === "comment" && on.page !== undefined) {
      comments.push({
        id,
        text,
        at,
        workspace,
        page: on.page,
        x: on.x ?? 0,
        y: on.y ?? 0,
        ...(on.version !== undefined && { version: on.version }),
      });
    } else if (kind === "reply" && on.comment !== undefined) {
      answers.push({ id, comment: on.comment, text, at, workspace });
    } else if (kind === "answer" && on.question !== undefined) {
      questions.push({ question: on.question, text, at, id, workspace });
    }
  }
  return { comments, answers, questions };
}

const NOWHERE = { x: 0, y: 0 } as const;

/**
 * Where a comment lands now, among the pages of `canvases`: the file holds no
 * block, so the one under its point is found in the page as the Studio draws
 * it. A comment on a state of a page is a comment on the page, in that state.
 */
export function importedComment(
  {
    id,
    page: drawn,
    x,
    y,
    text,
    at,
    version,
    space,
    workspace,
  }: CustomerComment,
  canvases: readonly PinCanvas[],
): ImportedComment {
  const state = stateOfPageId(drawn);
  const page = state?.page ?? drawn;
  const stateAndTime = {
    ...(state && { state: state.state }),
    ...(at && { at }),
    ...(version !== undefined && { version }),
    ...(space !== undefined && { space }),
    ...(workspace !== undefined && { workspace }),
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
