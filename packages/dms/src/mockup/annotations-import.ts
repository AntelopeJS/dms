import { z } from "zod";
import {
  anchorPlace,
  annotationTextSchema,
  type Held,
  lockedAnnotations,
  pointerSchema,
  withStatusAndText,
} from "./annotations";
import {
  exists,
  pinOffsetSchema,
  readAnnotationsFile,
  type StoredAnnotation,
  writeAnnotationsFile,
} from "./annotations-file";
import { defaultMockupsDir, mockupDirectory } from "./files";
import { newestVersion } from "./history";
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

async function noteOf(
  held: Held,
  id: string,
  { text, page, offset, block }: CustomerComment,
  version: number | undefined,
): Promise<StoredAnnotation | undefined> {
  const places = [
    ...(block ? [{ page, path: block.path, offset: block.offset }] : []),
    { page, offset },
  ];
  for (const place of places) {
    const anchored = await anchorPlace(held, place);
    if (anchored.kind !== "anchored") continue;
    return {
      id,
      anchor: anchored.anchor,
      offset: place.offset,
      text,
      importedText: text,
      status: "open",
      createdAt: new Date().toISOString(),
      ...(version !== undefined && { version }),
    };
  }
  return undefined;
}

/**
 * Adds the comments of a customer as open notes on the current spec. A
 * comment imported before is not added again: its note takes the text when the
 * customer changed it since, open again, and stays where it is. A text only
 * the team changed stays as the team wrote it. Undefined when the mockup does
 * not exist.
 */
export async function importAnnotations(
  name: MockupName,
  { comments }: AnnotationImport,
  mockupsDir = defaultMockupsDir(),
): Promise<ImportedAnnotations | undefined> {
  if (!(await exists(mockupDirectory(mockupsDir, name)))) return undefined;
  return lockedAnnotations(mockupsDir, name, async (held) => {
    const file = await readAnnotationsFile(held.path);
    const version = await newestVersion(mockupsDir, name);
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
      const note = known
        ? {
            ...withStatusAndText(known, { text, status: "open" }, version),
            importedText: text,
          }
        : await noteOf(held, id, comment, version);
      if (note) notes.set(id, note);
      imported[known ? "updated" : note ? "added" : "missing"].push(comment.id);
    }
    if (imported.added.length || imported.updated.length) {
      await writeAnnotationsFile(held.path, {
        ...file,
        annotations: [...notes.values()],
      });
    }
    return imported;
  });
}
