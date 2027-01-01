import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { blockAnchorSchema, noteAnchorSchema } from "./anchor";
import {
  ANNOTATIONS_FILE,
  MISSING_FILE,
  parseFsError,
  mockupDirectory,
  writeAtomically,
} from "./files";
import type { MockupName } from "./model";
import { annotationIdSchema } from "./model";

const JSON_INDENT = 2;

/** The version of an annotations file where no customer's comment holds a conversation, which a DMS from before conversations reads too. */
const FILE_VERSION = 3;

/** The version of an annotations file where a customer's comment holds a conversation: a DMS from before conversations refuses it, so it never drops one. */
const CONVERSATION_VERSION = 4;

/** The version of an annotations file where a comment or a message came from a workspace of the staging: a DMS from before it refuses it, so it never shows one to another workspace. */
const STAGING_VERSION = 5;

/** The id of a workspace of the staging, as a comment fetched from it names the workspace it came from. */
export const workspaceIdSchema = z.string().min(1).max(200);

/** Whether a note is still to be acted on, or done. */
export const statusSchema = z.enum(["open", "resolved"]);
const versionNumberSchema = z.number().int().positive();
const fractionSchema = z.number().min(0).max(1);

/** The id a note of a customer's comment takes: this prefix, then the id the customer file gave the comment. */
export const CUSTOMER_PREFIX = "customer-";

/**
 * What a reply to a customer's comment does with it: `fixed` (the page
 * changed) and `refused` close it, `planned` and `question` (an answer of
 * the customer is missing) leave it open.
 */
export const outcomeSchema = z.enum([
  "fixed",
  "refused",
  "planned",
  "question",
]);
export type ReplyOutcome = z.infer<typeof outcomeSchema>;

/**
 * One message of the conversation on a customer's comment after its first
 * text: an answer of the customer, or a reply of the team. `at` is when the
 * team got it. An answer of the customer carries `writtenAt`, when they last
 * changed it on their clock. A reply of the team carries its `outcome`,
 * absent when it was written with none, and `sentAt` once it left in a
 * customer file. An answer fetched from the staging carries the
 * `workspace` its author belongs to, which alone reads it there.
 */
const messageSchema = z.object({
  id: z.string(),
  from: z.enum(["customer", "team"]),
  text: z.string(),
  at: z.string(),
  writtenAt: z.string().optional(),
  outcome: outcomeSchema.optional(),
  sentAt: z.string().optional(),
  workspace: workspaceIdSchema.optional(),
});

/** The reply and the outcome the AI proposes for a customer's comment, which wait for the user. */
const proposalSchema = z.object({
  text: z.string(),
  outcome: outcomeSchema,
  at: z.string(),
});

/**
 * Where a pin sits on what it is on: fractions of its box, from its top left
 * corner, so the pin stays at the same spot of a block on every frame width.
 */
export const pinOffsetSchema = z
  .object({ x: fractionSchema, y: fractionSchema })
  .strict();
export type PinOffset = z.infer<typeof pinOffsetSchema>;

const storedSchema = z.object({
  id: annotationIdSchema,
  anchor: noteAnchorSchema,
  offset: pinOffsetSchema,
  text: z.string(),
  /** The text the customer last sent; absent on a note of the team, and on one imported before it was kept. */
  importedText: z.string().optional(),
  /** When the team got the customer's changed text; absent until the customer changed it. */
  importedAt: z.string().optional(),
  /** When the customer last changed `importedText`, on their clock; absent on a comment from a file that sent no time. */
  writtenAt: z.string().optional(),
  status: statusSchema,
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
  /** The id of the history version that was newest when the note was pinned, or that a customer's file showed when they wrote it; absent on a note written before versions. */
  version: versionNumberSchema.optional(),
  /** The id of the history version that was newest when the note was resolved. */
  resolvedVersion: versionNumberSchema.optional(),
  /** The state of the sketch the note was pinned on, else of its page; absent on the page itself and a sketch's default `html`. */
  state: z.string().optional(),
  /** On a customer's comment, the space of the file it was written in; absent from a file of every space. A customer's file holds only the conversations written in a file exported as it was, for its space or for every space. */
  fileSpace: z.string().optional(),
  /** On a customer's comment fetched from the staging, the workspace its author belongs to: only that workspace reads its conversation there. Absent on a comment from a customer file. */
  workspace: workspaceIdSchema.optional(),
  /** On a comment fetched from the staging, when a fetch found its author had deleted it there: it is resolved, and the staging never shows it again. */
  withdrawnAt: z.string().optional(),
  /** On a customer's comment, the conversation after its text, oldest first. */
  messages: z.array(messageSchema).optional(),
  /** On a customer's comment, the reply the AI proposes, until the user sends one. */
  proposal: proposalSchema.optional(),
});
export type StoredAnnotation = z.infer<typeof storedSchema>;

/** Whether `note` holds a customer's comment, which the team answers in a conversation. */
export function isCustomerNote(note: Pick<StoredAnnotation, "id">): boolean {
  return note.id.startsWith(CUSTOMER_PREFIX);
}

/** Where a note of a version 2 file sits on its block: that version had no offset. */
const VERSION_2_OFFSET: PinOffset = { x: 0, y: 0 };

/** An annotations file as stored, a version 2 file read as version 3. The version 3 file takes `version` and `resolvedVersion` as optional fields, the version 4 file a conversation on a customer's comment, and the version 5 file a comment or an answer fetched from the staging. */
const annotationsFileSchema = z.union([
  z.object({
    version: z.union([
      z.literal(FILE_VERSION),
      z.literal(CONVERSATION_VERSION),
      z.literal(STAGING_VERSION),
    ]),
    annotations: z.array(storedSchema),
  }),
  z
    .object({
      version: z.literal(2),
      annotations: z.array(
        storedSchema
          .omit({ offset: true })
          .extend({ anchor: blockAnchorSchema }),
      ),
    })
    .transform(({ annotations }): AnnotationsFile => ({
      version: FILE_VERSION,
      annotations: annotations.map((note) => ({
        ...note,
        offset: VERSION_2_OFFSET,
      })),
    })),
]);

/** An annotations file: the version it was read as, and its notes as stored. */
export interface AnnotationsFile {
  version:
    | typeof FILE_VERSION
    | typeof CONVERSATION_VERSION
    | typeof STAGING_VERSION;
  annotations: StoredAnnotation[];
}

export async function exists(directory: string): Promise<boolean> {
  try {
    return (await stat(directory)).isDirectory();
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return false;
    throw error;
  }
}

export async function readAnnotationsFile(
  path: string,
): Promise<AnnotationsFile> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) {
      return { version: FILE_VERSION, annotations: [] };
    }
    throw error;
  }
  const parsed = annotationsFileSchema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    throw new Error(
      `${path} is not an annotations file: ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

/** The version `note` needs: 5 once it came from the staging, 4 once it holds a conversation or the space of the file it came from, else 3. */
function versionOf({
  messages = [],
  proposal,
  fileSpace,
  workspace,
  withdrawnAt,
}: StoredAnnotation): AnnotationsFile["version"] {
  if (
    workspace !== undefined ||
    withdrawnAt !== undefined ||
    messages.some((message) => message.workspace !== undefined)
  ) {
    return STAGING_VERSION;
  }
  return messages.length > 0 || proposal || fileSpace !== undefined
    ? CONVERSATION_VERSION
    : FILE_VERSION;
}

/** Writes `file` as version 5 once a comment came from the staging, as version 4 once a customer's comment holds a conversation or the space of the file it came from, and never back: a merge with a branch that wrote an older one would let an older DMS read it, drop the space that keeps a comment out of another space's file, or show a workspace's comment to another one. */
export function writeAnnotationsFile(
  path: string,
  { version: read, annotations }: AnnotationsFile,
): Promise<void> {
  const version = Math.max(read, ...annotations.map(versionOf));
  return writeAtomically(
    path,
    `${JSON.stringify({ version, annotations }, null, JSON_INDENT)}\n`,
  );
}

export function annotationsPath(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), ANNOTATIONS_FILE);
}
