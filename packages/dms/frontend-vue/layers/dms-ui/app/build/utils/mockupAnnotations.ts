import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

export type MockupAnnotationStatus = "open" | "resolved";

/**
 * The block a note is about: the node whose id is `block`, on the page `page`
 * when set, then the children whose ids are `steps`.
 */
export interface MockupBlockAnchor {
  block: string;
  steps: string[];
  page?: string;
}

/** What a note is on: a block, or the page `page` as a whole. */
export type MockupNoteAnchor = MockupBlockAnchor | { page: string };

/** Where a pin sits on its block or page: fractions of its box, from its top left corner. */
export interface MockupPinOffset {
  x: number;
  y: number;
}

/** What a reply does with a customer's comment: `fixed` and `refused` close it, `planned` and `question` leave it open. */
export type MockupReplyOutcome = "fixed" | "refused" | "planned" | "question";

export const MOCKUP_REPLY_OUTCOMES: readonly MockupReplyOutcome[] = [
  "fixed",
  "planned",
  "question",
  "refused",
];

/** The color of each outcome's badge: done, in progress, waiting on the customer, closed. */
export const MOCKUP_OUTCOME_COLORS: Record<
  MockupReplyOutcome,
  "success" | "info" | "warning" | "neutral"
> = {
  fixed: "success",
  planned: "info",
  question: "warning",
  refused: "neutral",
};

/** One message of the conversation on a customer's comment after its text: an answer of the customer, or a reply of the team, with `sentAt` once it left in a customer file. */
export interface MockupNoteMessage {
  id: string;
  from: "customer" | "team";
  text: string;
  at: string;
  outcome?: MockupReplyOutcome;
  sentAt?: string;
  /** On an answer fetched from the staging, the workspace its author belongs to. */
  workspace?: string;
}

/** The reply and outcome the AI proposes for a customer's comment, which wait for the user. */
export interface MockupReplyProposal {
  text: string;
  outcome: MockupReplyOutcome;
  at: string;
}

/**
 * A reviewer's pin. `page` and `path` are where it is now: both on a block,
 * `page` alone on a page, neither when its block or page was removed.
 * `version` is the number of the history version it was pinned on, and
 * `resolvedVersion` the one it was resolved on.
 */
export interface MockupAnnotation {
  id: string;
  anchor: MockupNoteAnchor;
  offset: MockupPinOffset;
  page?: string;
  /** Spec JSON pointer of the note's block now. */
  path?: string;
  text: string;
  status: MockupAnnotationStatus;
  createdAt: string;
  resolvedAt?: string;
  version?: number;
  resolvedVersion?: number;
  /** The state of the sketch the note was pinned on, else of its page; absent on the page itself and a sketch's own `html`. */
  state?: string;
  /** On a customer's comment, what the customer wrote, which `text` may reword. */
  importedText?: string;
  /** On a customer's comment, the space of the file it was written in; absent from a file of every space. */
  fileSpace?: string;
  /** On a comment fetched from the staging, the workspace its author belongs to: the replies leave with the next deployment, to that workspace alone. */
  workspace?: string;
  /** On a comment fetched from the staging, when a fetch found its author had deleted it there. */
  withdrawnAt?: string;
  /** On a customer's comment, the conversation after its text, oldest first. */
  messages?: MockupNoteMessage[];
  /** On a customer's comment, the reply the AI proposes. */
  proposal?: MockupReplyProposal;
}

/** Whether `note` holds a customer's comment, imported from their file, which the team answers in a conversation. */
export function isCustomerNote(note: Pick<MockupAnnotation, "id">): boolean {
  return note.id.startsWith("customer-");
}

/** What the customer wrote on their comment `note`: a rewording of the team never shows as theirs. */
export function customerWords(
  note: Pick<MockupAnnotation, "text" | "importedText">,
): string {
  return note.importedText ?? note.text;
}

/**
 * Where a pin is put: on the node at `path` of page `page`, or on the page
 * itself without `path`, and the state of the sketch, else of the page, drawn there.
 */
export interface MockupPinPlace {
  page: string;
  path?: string;
  offset: MockupPinOffset;
  state?: string;
}

/** What `POST /api/mockup/:name/annotations` takes. */
export interface MockupAnnotationDraft extends MockupPinPlace {
  text: string;
}

/** What `PATCH /api/mockup/:name/annotations/:id` takes; `reply` goes on a customer's comment alone. */
export interface MockupAnnotationPatch {
  status?: MockupAnnotationStatus;
  text?: string;
  place?: MockupPinPlace;
  reply?: { text: string; outcome?: MockupReplyOutcome };
}

function isOptionalNumber(value: Parameters<typeof isNumber>[0]): boolean {
  return value === undefined || isNumber(value);
}

function isAnchor(
  value: Parameters<typeof isObject>[0],
): value is MockupNoteAnchor {
  if (!isRecord(value)) return false;
  if (value.block === undefined) return isString(value.page);
  return (
    isString(value.block) &&
    Array.isArray(value.steps) &&
    value.steps.every((step) => isString(step)) &&
    isOptionalString(value.page)
  );
}

function isFraction(value: Parameters<typeof isNumber>[0]): boolean {
  return isNumber(value) && value >= 0 && value <= 1;
}

function isOffset(
  value: Parameters<typeof isObject>[0],
): value is MockupPinOffset {
  return isRecord(value) && isFraction(value.x) && isFraction(value.y);
}

const OUTCOMES = new Set<string>(MOCKUP_REPLY_OUTCOMES);

function isOutcome(
  value: Parameters<typeof isObject>[0],
): value is MockupReplyOutcome {
  return isString(value) && OUTCOMES.has(value);
}

function isMessage(
  value: Parameters<typeof isObject>[0],
): value is MockupNoteMessage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    (value.from === "customer" || value.from === "team") &&
    isString(value.text) &&
    isString(value.at) &&
    (value.outcome === undefined || isOutcome(value.outcome)) &&
    isOptionalString(value.sentAt) &&
    isOptionalString(value.workspace)
  );
}

function isProposal(
  value: Parameters<typeof isObject>[0],
): value is MockupReplyProposal {
  return (
    isRecord(value) &&
    isString(value.text) &&
    isOutcome(value.outcome) &&
    isString(value.at)
  );
}

/** The fields of an annotation that hold a text when set. */
const OPTIONAL_TEXTS = [
  "page",
  "path",
  "resolvedAt",
  "state",
  "importedText",
  "fileSpace",
  "workspace",
  "withdrawnAt",
] as const satisfies readonly (keyof MockupAnnotation)[];

function isAnnotation(
  value: Parameters<typeof isObject>[0],
): value is MockupAnnotation {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isAnchor(value.anchor) &&
    isOffset(value.offset) &&
    isString(value.text) &&
    (value.status === "open" || value.status === "resolved") &&
    isString(value.createdAt) &&
    OPTIONAL_TEXTS.every((key) => isOptionalString(value[key])) &&
    isOptionalNumber(value.version) &&
    isOptionalNumber(value.resolvedVersion) &&
    (value.messages === undefined ||
      (Array.isArray(value.messages) && value.messages.every(isMessage))) &&
    (value.proposal === undefined || isProposal(value.proposal))
  );
}

/** The annotation a `POST` or `PATCH` answers, or undefined when the answer is not one. */
export function parseAnnotation(
  value: Parameters<typeof isObject>[0],
): MockupAnnotation | undefined {
  return isAnnotation(value) ? value : undefined;
}

/** The annotations of an `{ annotations }` answer or event, or undefined when it is not one. */
export function parseAnnotations(
  value: Parameters<typeof isObject>[0],
): MockupAnnotation[] | undefined {
  if (!isRecord(value)) return undefined;
  const { annotations } = value;
  return Array.isArray(annotations) && annotations.every(isAnnotation)
    ? annotations
    : undefined;
}

/** `annotation` with the answer of a `PATCH` or `POST` merged into `list`, newest last. */
export function upsertAnnotation(
  list: readonly MockupAnnotation[],
  annotation: MockupAnnotation,
): MockupAnnotation[] {
  const exists = list.some((entry) => entry.id === annotation.id);
  return exists
    ? list.map((entry) => (entry.id === annotation.id ? annotation : entry))
    : [...list, annotation];
}
