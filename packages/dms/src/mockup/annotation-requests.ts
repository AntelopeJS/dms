import { z } from "zod";
import {
  outcomeSchema,
  pinOffsetSchema,
  statusSchema,
} from "./annotations-file";
import { pageRefSchema } from "./model";
import { SKETCH_STATE_PATTERN } from "./sketch-limits";

const MAX_TEXT = 2000;
const MAX_POINTER = 2048;

export const annotationTextSchema = z.string().trim().min(1).max(MAX_TEXT);

/** A spec JSON pointer: `""` or `/`-led segments. */
export const pointerSchema = z
  .string()
  .max(MAX_POINTER)
  .regex(/^(?:\/[^/]*)*$/);

/** The named state of a page, or of a sketch, a note was pinned on, as the viewer drew it. */
const sketchStateSchema = z.string().regex(SKETCH_STATE_PATTERN);

/**
 * Where a reviewer puts a pin: on the node at the spec pointer `path` of the
 * page `page`, or on the page itself when there is no `path`, at `offset`.
 * A page the mockup draws without holding has no `path` and is named by its ref.
 * `state` names the state of the sketch drawn there, else the state the page
 * was drawn in; absent on the page itself and a sketch's default `html`.
 */
export const annotationPlaceSchema = z
  .object({
    page: pageRefSchema,
    path: pointerSchema.optional(),
    offset: pinOffsetSchema,
    state: sketchStateSchema.optional(),
  })
  .strict();
export type AnnotationPlace = z.infer<typeof annotationPlaceSchema>;

/** What a reviewer posts to pin a note: a place in the current spec, and the note. */
export const annotationDraftSchema = annotationPlaceSchema
  .extend({ text: annotationTextSchema })
  .strict();
export type AnnotationDraft = z.infer<typeof annotationDraftSchema>;

/** A reply of the team to a customer's comment, and what it does with it; one with no outcome leaves its status as it is. */
export const annotationReplySchema = z
  .object({ text: annotationTextSchema, outcome: outcomeSchema.optional() })
  .strict();
export type AnnotationReply = z.infer<typeof annotationReplySchema>;

/** What an update may change of an annotation: its status, its text, where it is pinned, and on a customer's comment the reply the user sends. */
export const annotationPatchSchema = z
  .object({
    status: statusSchema.optional(),
    text: annotationTextSchema.optional(),
    place: annotationPlaceSchema.optional(),
    reply: annotationReplySchema.optional(),
  })
  .strict();
export type AnnotationPatch = z.infer<typeof annotationPatchSchema>;
