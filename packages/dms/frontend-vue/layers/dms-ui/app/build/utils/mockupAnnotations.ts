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

/** What `PATCH /api/mockup/:name/annotations/:id` takes. */
export interface MockupAnnotationPatch {
  status?: MockupAnnotationStatus;
  text?: string;
  place?: MockupPinPlace;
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

function isAnnotation(
  value: Parameters<typeof isObject>[0],
): value is MockupAnnotation {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isAnchor(value.anchor) &&
    isOffset(value.offset) &&
    isOptionalString(value.page) &&
    isOptionalString(value.path) &&
    isString(value.text) &&
    (value.status === "open" || value.status === "resolved") &&
    isString(value.createdAt) &&
    isOptionalString(value.resolvedAt) &&
    isOptionalNumber(value.version) &&
    isOptionalNumber(value.resolvedVersion) &&
    isOptionalString(value.state)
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
