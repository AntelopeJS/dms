import { z } from "zod";
import {
  annotationPlaceSchema,
  annotationTextSchema,
  pointerSchema,
} from "./annotation-requests";
import {
  anchorPlace,
  type Held,
  lockedAnnotations,
  type PlacementRefusal,
  withStatusAndText,
} from "./annotations";
import {
  CUSTOMER_PREFIX,
  pinOffsetSchema,
  readAnnotationsFile,
  type StoredAnnotation,
  writeAnnotationsFile,
} from "./annotations-file";
import { defaultMockupsDir } from "./files";
import { versionIds } from "./history-store";
import type { MockupName } from "./model";
import { pageRefSchema } from "./model";
import { pageIdSchema } from "./slug";

const MAX_COMMENTS = 500;

/** The id the customer file gives a comment or an answer. */
const customerIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,32}$/);

const customerCommentSchema = z
  .object({
    id: customerIdSchema,
    text: annotationTextSchema,
    page: pageRefSchema,
    offset: pinOffsetSchema,
    block: z
      .object({ path: pointerSchema, offset: pinOffsetSchema })
      .strict()
      .optional(),
    state: annotationPlaceSchema.shape.state,
    at: z.iso.datetime({ offset: true }).optional(),
    /** The version the customer's file shows, absent in a mail from a file before versions. */
    version: z.number().int().positive().optional(),
    /** The space the customer's file was exported for, absent from a file of every space. */
    space: pageIdSchema.optional(),
  })
  .strict();
type CustomerComment = z.infer<typeof customerCommentSchema>;

/** The customer's answer `id` to the conversation on their comment `comment`, and `at`, when they last changed it on their clock: a mail sent before carries an older one. */
const customerAnswerSchema = z
  .object({
    id: customerIdSchema,
    comment: customerIdSchema,
    text: annotationTextSchema,
    at: z.iso.datetime({ offset: true }),
  })
  .strict();
type CustomerAnswer = z.infer<typeof customerAnswerSchema>;

/** What the viewer posts to import a customer's comments and their answers to the team's replies. */
export const annotationImportSchema = z
  .object({
    comments: z.array(customerCommentSchema).max(MAX_COMMENTS),
    answers: z.array(customerAnswerSchema).max(MAX_COMMENTS).optional(),
  })
  .strict()
  .refine(
    ({ comments, answers = [] }) => comments.length + answers.length > 0,
    "An import holds a comment or an answer",
  );
export type AnnotationImport = z.infer<typeof annotationImportSchema>;

/**
 * What became of each comment and answer of an import, by the id the file
 * gave it: `answered` holds the answers added to a conversation or changed,
 * and `missing` the comments whose page the mockup lacks now and the answers
 * whose comment is gone.
 */
export interface ImportedAnnotations {
  added: string[];
  updated: string[];
  answered: string[];
  unchanged: string[];
  missing: string[];
}

/** What an import answers: what became of its comments, or why it wrote nothing. */
export type AnnotationImportOutcome =
  | { kind: "imported"; imported: ImportedAnnotations }
  | { kind: "no_mockup" }
  | Extract<PlacementRefusal, { kind: "spec_invalid" }>;

/** The note of a comment on its block, else on its page, or why its page takes none. */
async function noteOf(
  held: Held,
  id: string,
  { text, page, offset, block, state, at, space }: CustomerComment,
  version: number | undefined,
): Promise<{ kind: "note"; note: StoredAnnotation } | PlacementRefusal> {
  const places = [
    ...(block ? [{ page, path: block.path, offset: block.offset }] : []),
    { page, offset },
  ];
  let refused: PlacementRefusal = { kind: "no_node" };
  for (const place of places) {
    const anchored = await anchorPlace(held, place);
    if (anchored.kind !== "anchored") {
      refused = anchored;
      continue;
    }
    const note: StoredAnnotation = {
      id,
      anchor: anchored.anchor,
      offset: place.offset,
      text,
      importedText: text,
      ...(at !== undefined && { writtenAt: at }),
      status: "open",
      createdAt: new Date().toISOString(),
      ...(version !== undefined && { version }),
      ...(state !== undefined && { state }),
      ...(space !== undefined && { fileSpace: space }),
    };
    return { kind: "note", note };
  }
  return refused;
}

/** Whether `comment` changes the text the customer gave `note`: a mail written before the one the note took, as an older one pasted last, does not. */
function isNewerText(
  note: StoredAnnotation,
  { text, at }: CustomerComment,
): boolean {
  if ((note.importedText ?? note.text) === text) return false;
  return (
    at === undefined ||
    note.writtenAt === undefined ||
    Date.parse(at) > Date.parse(note.writtenAt)
  );
}

/** `note` with the customer's `answer` at the end of its conversation, as the team gets it now, open again, and without the proposal of the AI, which did not read it; undefined when it holds that answer already, or one the customer wrote later. */
function answered(
  note: StoredAnnotation,
  { id, text, at }: CustomerAnswer,
  version: number | undefined,
): StoredAnnotation | undefined {
  const messages = note.messages ?? [];
  const known = messages.find((message) => message.id === id);
  if (
    known &&
    (known.text === text ||
      (known.writtenAt !== undefined &&
        Date.parse(at) <= Date.parse(known.writtenAt)))
  ) {
    return undefined;
  }
  const { proposal: _stale, ...rest } = withStatusAndText(
    note,
    { status: "open" },
    version,
  );
  return {
    ...rest,
    messages: [
      ...messages.filter((message) => message !== known),
      {
        id,
        from: "customer",
        text,
        at: new Date().toISOString(),
        writtenAt: at,
      },
    ],
  };
}

/**
 * Adds the comments of a customer as open notes on the current spec. A
 * comment imported before is not added again: its note takes the text when the
 * customer changed it since, open again, and stays where it is; a text the
 * customer wrote before the one the note holds, from an older mail, changes
 * nothing. A text only
 * the team changed stays as the team wrote it. A new note is pinned on the
 * version the customer's file showed, or the newest one when the mail names
 * none the history knows. An answer of the customer goes
 * at the end of the conversation on its comment and opens it again. Writes
 * nothing when the mockup does not exist, or when a new comment is on a page
 * of a spec that does not parse.
 */
export async function importAnnotations(
  name: MockupName,
  { comments, answers = [] }: AnnotationImport,
  mockupsDir = defaultMockupsDir(),
): Promise<AnnotationImportOutcome> {
  return lockedAnnotations(
    mockupsDir,
    name,
    async (held): Promise<AnnotationImportOutcome> => {
      const file = await readAnnotationsFile(held.path);
      const ids = await versionIds(mockupsDir, name);
      const version = ids.newest;
      const idOf = new Map<number, number>(
        [...ids.numberOf].map(([id, shown]) => [shown, id]),
      );
      const notes = new Map(file.annotations.map((note) => [note.id, note]));
      const imported: ImportedAnnotations = {
        added: [],
        updated: [],
        answered: [],
        unchanged: [],
        missing: [],
      };
      for (const comment of comments) {
        const id = `${CUSTOMER_PREFIX}${comment.id}`;
        const known = notes.get(id);
        if (known && !isNewerText(known, comment)) {
          imported.unchanged.push(comment.id);
          continue;
        }
        const { text, at } = comment;
        if (known) {
          const { proposal: _stale, ...reopened } = withStatusAndText(
            known,
            { text, status: "open" },
            version,
          );
          notes.set(id, {
            ...reopened,
            importedText: text,
            importedAt: new Date().toISOString(),
            ...(at !== undefined && { writtenAt: at }),
          });
          imported.updated.push(comment.id);
          continue;
        }
        const seen =
          (comment.version === undefined
            ? undefined
            : idOf.get(comment.version)) ?? version;
        const placed = await noteOf(held, id, comment, seen);
        if (placed.kind === "spec_invalid") return placed;
        if (placed.kind === "note") notes.set(id, placed.note);
        imported[placed.kind === "note" ? "added" : "missing"].push(comment.id);
      }
      for (const answer of answers) {
        const id = `${CUSTOMER_PREFIX}${answer.comment}`;
        const note = notes.get(id);
        const next = note && answered(note, answer, version);
        if (next) notes.set(id, next);
        imported[note ? (next ? "answered" : "unchanged") : "missing"].push(
          answer.id,
        );
      }
      if (
        imported.added.length ||
        imported.updated.length ||
        imported.answered.length
      ) {
        await writeAnnotationsFile(held.path, {
          ...file,
          annotations: [...notes.values()],
        });
      }
      return { kind: "imported", imported };
    },
  );
}
