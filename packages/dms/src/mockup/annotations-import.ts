import { z } from "zod";
import {
  anchorPlace,
  annotationPlaceSchema,
  annotationTextSchema,
  type Held,
  lockedAnnotations,
  type PlacementRefusal,
  pointerSchema,
  withStatusAndText,
} from "./annotations";
import {
  pinOffsetSchema,
  readAnnotationsFile,
  type StoredAnnotation,
  writeAnnotationsFile,
} from "./annotations-file";
import { defaultMockupsDir } from "./files";
import { versionIds } from "./history-store";
import type { MockupName } from "./model";
import { pageRefSchema } from "./model";

const MAX_COMMENTS = 500;

const CUSTOMER_PREFIX = "customer-";

const customerCommentSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/),
    text: annotationTextSchema,
    page: pageRefSchema,
    offset: pinOffsetSchema,
    block: z
      .object({ path: pointerSchema, offset: pinOffsetSchema })
      .strict()
      .optional(),
    state: annotationPlaceSchema.shape.state,
  })
  .strict();
type CustomerComment = z.infer<typeof customerCommentSchema>;

/** What the viewer posts to import a customer's comments. */
export const annotationImportSchema = z
  .object({ comments: z.array(customerCommentSchema).min(1).max(MAX_COMMENTS) })
  .strict();
export type AnnotationImport = z.infer<typeof annotationImportSchema>;

/** What became of each comment of an import, by the id the file gave it: `missing` holds those whose page the mockup lacks now. */
export interface ImportedAnnotations {
  added: string[];
  updated: string[];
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
  { text, page, offset, block, state }: CustomerComment,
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
      status: "open",
      createdAt: new Date().toISOString(),
      ...(version !== undefined && { version }),
      ...(state !== undefined && { state }),
    };
    return { kind: "note", note };
  }
  return refused;
}

/**
 * Adds the comments of a customer as open notes on the current spec. A
 * comment imported before is not added again: its note takes the text when the
 * customer changed it since, open again, and stays where it is. A text only
 * the team changed stays as the team wrote it. Writes nothing when the mockup
 * does not exist, or when a new comment is on a page of a spec that does not
 * parse.
 */
export async function importAnnotations(
  name: MockupName,
  { comments }: AnnotationImport,
  mockupsDir = defaultMockupsDir(),
): Promise<AnnotationImportOutcome> {
  return lockedAnnotations(
    mockupsDir,
    name,
    async (held): Promise<AnnotationImportOutcome> => {
      const file = await readAnnotationsFile(held.path);
      const version = (await versionIds(mockupsDir, name)).newest;
      const notes = new Map(file.annotations.map((note) => [note.id, note]));
      const imported: ImportedAnnotations = {
        added: [],
        updated: [],
        unchanged: [],
        missing: [],
      };
      for (const comment of comments) {
        const id = `${CUSTOMER_PREFIX}${comment.id}`;
        const known = notes.get(id);
        if (known && (known.importedText ?? known.text) === comment.text) {
          imported.unchanged.push(comment.id);
          continue;
        }
        const { text } = comment;
        if (known) {
          notes.set(id, {
            ...withStatusAndText(known, { text, status: "open" }, version),
            importedText: text,
          });
          imported.updated.push(comment.id);
          continue;
        }
        const placed = await noteOf(held, id, comment, version);
        if (placed.kind === "spec_invalid") return placed;
        if (placed.kind === "note") notes.set(id, placed.note);
        imported[placed.kind === "note" ? "added" : "missing"].push(comment.id);
      }
      if (imported.added.length || imported.updated.length) {
        await writeAnnotationsFile(held.path, {
          ...file,
          annotations: [...notes.values()],
        });
      }
      return { kind: "imported", imported };
    },
  );
}
