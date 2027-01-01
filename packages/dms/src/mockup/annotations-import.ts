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
  workspaceIdSchema,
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
    /** The workspace of the staging its author belongs to, on a comment fetched from the staging. */
    workspace: workspaceIdSchema.optional(),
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
    /** The workspace of the staging its author belongs to, on an answer fetched from the staging. */
    workspace: workspaceIdSchema.optional(),
  })
  .strict();
type CustomerAnswer = z.infer<typeof customerAnswerSchema>;

/** The most comments, and the most answers, a fetch from the staging brings back: every one of every workspace, far more than a review takes. */
const MAX_FETCHED = 5000;

/** The largest body an import of comments or of answers to questions takes: a fetch from the staging sends every comment and answer of every workspace in one. */
export const MAX_IMPORT_BODY_BYTES = 16 * 1024 * 1024;

/**
 * What the viewer posts to import a customer's comments and their answers to
 * the team's replies. `staging` marks a fetch from the staging, which holds
 * every comment the staging keeps: a comment fetched before that it lacks
 * was deleted there.
 */
export const annotationImportSchema = z
  .object({
    comments: z.array(customerCommentSchema).max(MAX_FETCHED),
    answers: z.array(customerAnswerSchema).max(MAX_FETCHED).optional(),
    staging: z.literal(true).optional(),
  })
  .strict()
  .refine(
    ({ comments, answers = [], staging }) =>
      staging ||
      (comments.length <= MAX_COMMENTS && answers.length <= MAX_COMMENTS),
    `A customer's mail holds at most ${MAX_COMMENTS} comments and ${MAX_COMMENTS} answers`,
  )
  .refine(
    ({ comments, answers = [], staging }) =>
      staging || comments.length + answers.length > 0,
    "An import holds a comment or an answer",
  );
export type AnnotationImport = z.infer<typeof annotationImportSchema>;

/**
 * What became of each comment and answer of an import, by the id the file
 * gave it: `answered` holds the answers added to a conversation or changed,
 * `missing` the comments whose page the mockup lacks now, or whose id a
 * comment from elsewhere holds, and the answers whose comment is gone, and
 * `withdrawn` the comments fetched before that a fetch from the staging
 * found deleted there.
 */
export interface ImportedAnnotations {
  added: string[];
  updated: string[];
  answered: string[];
  unchanged: string[];
  missing: string[];
  withdrawn: string[];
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
  { text, page, offset, block, state, at, space, workspace }: CustomerComment,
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
      ...(workspace !== undefined && { workspace }),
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

/** `note` with the customer's `answer` at the end of its conversation, as the team gets it now, open again, and without the proposal of the AI, which did not read it; undefined when it holds that answer already, or one the customer wrote later. An answer is known by its id in the workspace it came from. */
function answered(
  note: StoredAnnotation,
  { id, text, at, workspace }: CustomerAnswer,
  version: number | undefined,
): StoredAnnotation | undefined {
  const messages = note.messages ?? [];
  const known = messages.find(
    (message) => message.id === id && message.workspace === workspace,
  );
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
        ...(workspace !== undefined && { workspace }),
      },
    ],
  };
}

/** Whether an answer of `workspace`, or of a customer file when none, may join the conversation on `note`: one from a customer file, or from that workspace. */
const takesAnswerOf = (note: StoredAnnotation, workspace?: string) =>
  note.workspace === undefined || note.workspace === workspace;

/** `note` as its author deleted it on the staging: resolved, and kept with the team's replies and the AI's proposal. An open note is resolved at the instant it is withdrawn, which {@link returned} reads. */
function withdrawn(
  note: StoredAnnotation,
  version: number | undefined,
): StoredAnnotation {
  const at = new Date().toISOString();
  return {
    ...withStatusAndText(note, { status: "resolved" }, version),
    ...(note.status === "open" && { resolvedAt: at }),
    withdrawnAt: at,
  };
}

/** `note`, which an earlier fetch found deleted, brought again by this one: open again when its withdrawal resolved it, as a `resolvedAt` at the instant of its `withdrawnAt` says, else as the team left it. */
function returned(
  note: StoredAnnotation,
  version: number | undefined,
): StoredAnnotation {
  const { withdrawnAt, ...kept } = note;
  return kept.resolvedAt === withdrawnAt
    ? withStatusAndText(kept, { status: "open" }, version)
    : kept;
}

/** The note `known` with the text of `comment`, open again, when the customer changed it since, or {@link returned} when an earlier fetch found it deleted and this one brings it; why it changes nothing else: a comment from elsewhere holds its id, or the import holds no newer text. */
function takeKnown(
  known: StoredAnnotation,
  comment: CustomerComment,
  version: number | undefined,
):
  | { kind: "updated"; note: StoredAnnotation }
  | { kind: "missing" | "unchanged" } {
  if (known.workspace !== comment.workspace) return { kind: "missing" };
  const kept =
    known.withdrawnAt === undefined ? known : returned(known, version);
  if (!isNewerText(kept, comment)) {
    return kept === known
      ? { kind: "unchanged" }
      : { kind: "updated", note: kept };
  }
  const { text, at } = comment;
  const { proposal: _stale, ...reopened } = withStatusAndText(
    kept,
    { text, status: "open" },
    version,
  );
  return {
    kind: "updated",
    note: {
      ...reopened,
      importedText: text,
      importedAt: new Date().toISOString(),
      ...(at !== undefined && { writtenAt: at }),
    },
  };
}

/** Puts each answer of `answers` at the end of the conversation it answers in `notes`, and tells `imported`. */
function addAnswers(
  notes: Map<string, StoredAnnotation>,
  answers: readonly CustomerAnswer[],
  version: number | undefined,
  imported: ImportedAnnotations,
): void {
  for (const answer of answers) {
    const id = `${CUSTOMER_PREFIX}${answer.comment}`;
    const found = notes.get(id);
    const note =
      found && takesAnswerOf(found, answer.workspace) ? found : undefined;
    const next = note && answered(note, answer, version);
    if (next) notes.set(id, next);
    imported[note ? (next ? "answered" : "unchanged") : "missing"].push(
      answer.id,
    );
  }
}

/** Resolves each note of `notes` fetched from the staging before that `comments`, every comment the staging holds, lacks, and tells `imported`. */
function withdrawDeleted(
  notes: Map<string, StoredAnnotation>,
  comments: readonly CustomerComment[],
  version: number | undefined,
  imported: ImportedAnnotations,
): void {
  const fetched = new Set(
    comments.map(({ id, workspace }) => `${workspace}\0${id}`),
  );
  for (const [id, note] of notes) {
    const key = id.slice(CUSTOMER_PREFIX.length);
    if (note.workspace === undefined || note.withdrawnAt !== undefined)
      continue;
    if (fetched.has(`${note.workspace}\0${key}`)) continue;
    notes.set(id, withdrawn(note, version));
    imported.withdrawn.push(key);
  }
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
 * at the end of the conversation on its comment and opens it again. A
 * comment or an answer fetched from the staging keeps the workspace its
 * author belongs to: it never takes the place of a comment from a customer
 * file or from another workspace, and answers only the conversations of a
 * customer file or of its own workspace. A fetch from the staging resolves
 * each comment fetched before that its author deleted there, and keeps
 * everything the team wrote on it; a later fetch that brings it again takes
 * back the status it had. Writes nothing when the mockup does not
 * exist, or when a new comment is on a page of a spec that does not parse.
 */
export async function importAnnotations(
  name: MockupName,
  { comments, answers = [], staging }: AnnotationImport,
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
        withdrawn: [],
      };
      for (const comment of comments) {
        const id = `${CUSTOMER_PREFIX}${comment.id}`;
        const known = notes.get(id);
        if (known) {
          const next = takeKnown(known, comment, version);
          if (next.kind === "updated") notes.set(id, next.note);
          imported[next.kind].push(comment.id);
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
      addAnswers(notes, answers, version, imported);
      if (staging) withdrawDeleted(notes, comments, version, imported);
      const { added, updated, answered: joined, withdrawn: gone } = imported;
      if (added.length + updated.length + joined.length + gone.length > 0) {
        await writeAnnotationsFile(held.path, {
          ...file,
          annotations: [...notes.values()],
        });
      }
      return { kind: "imported", imported };
    },
  );
}
