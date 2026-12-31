import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  anchorSite,
  type BlockTree,
  locateAnchor,
  locateBlock,
  type NoteAnchor,
  type NoteSite,
  onDrawnPage,
  viewOf,
} from "./anchor";
import { parseSpec } from "./parse-spec";
import {
  annotationsPath,
  exists,
  isCustomerNote,
  outcomeSchema,
  pinOffsetSchema,
  readAnnotationsFile,
  type ReplyOutcome,
  statusSchema,
  type StoredAnnotation,
  writeAnnotationsFile,
} from "./annotations-file";
import { defaultMockupsDir, mockupDirectory } from "./files";
import { versionIds, type VersionIds } from "./history-store";
import type { Json, JsonObject, MockupIssue, MockupName } from "./model";
import {
  isHeldOutsideSpec,
  jsonPointer,
  pageRefSchema,
  specValueAt,
} from "./model";
import { SKETCH_STATE_PATTERN } from "./sketch-limits";
import {
  readSpecSource,
  readSpecFile,
  type SpecStamper,
  unreadableIssue,
  withSpecLock,
} from "./source";

const MAX_TEXT = 2000;
const MAX_POINTER = 2048;
const ID_BYTES = 12;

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

/**
 * A reviewer's pin on a mockup: a note on one block, or on one page as a
 * whole, at `offset` of its box. The file stores `anchor` and no location.
 * `page` and `path` are where the note is now, the page the viewer draws it on
 * and its block's spec pointer, set when a note is served: `page` alone for a
 * note on a page, neither when its block or page was removed. `version` is the number of the history version the note was pinned on; a
 * note written before versions is served as pinned on the newest one.
 * `resolvedVersion` is the number of the version it was resolved on. The file stores each by the version's id.
 * `importedText`, on a customer's comment, is what the customer wrote, which
 * `text` may reword: only those words go back to the customer.
 */
export type MockupAnnotation = StoredAnnotation & Partial<NoteSite>;

/** Why a note could not be pinned where it was asked: nothing is there, its block cannot be told apart from another, or the spec does not parse. */
export type PlacementRefusal =
  | { kind: "no_node" }
  | { kind: "ambiguous" }
  | { kind: "spec_invalid"; errors: MockupIssue[] };

/** What creating an annotation answers. */
export type AnnotationCreation =
  | { kind: "created"; annotation: MockupAnnotation }
  | { kind: "no_mockup" }
  | PlacementRefusal;

/** What updating an annotation answers; `not_customer` refuses a reply to a note of the team, and `customer_words` a new text or status on a customer's comment, which keeps their words and changes through a reply. */
export type AnnotationUpdate =
  | { kind: "updated"; annotation: MockupAnnotation }
  | { kind: "no_mockup" }
  | { kind: "no_annotation" }
  | { kind: "not_customer" }
  | { kind: "customer_words" }
  | PlacementRefusal;

/** The anchor a place gets, or why it gets none. */
type Anchoring = { kind: "anchored"; anchor: NoteAnchor } | PlacementRefusal;

/** What a writer of a mockup's annotations holds while it runs: the mockup, its annotations path and the stamp writer of its spec lock. */
export interface Held {
  mockupsDir: string;
  name: MockupName;
  stamp: SpecStamper;
  path: string;
}

/**
 * Runs `run` holding the spec lock of the mockup. Every writer of annotations
 * takes the spec lock, and a note's anchoring may write the spec. The mockup
 * is looked for once the lock is held, so one deleted meanwhile answers
 * `no_mockup`.
 */
export function lockedAnnotations<Result>(
  mockupsDir: string,
  name: MockupName,
  run: (held: Held) => Promise<Result>,
): Promise<Result | { kind: "no_mockup" }> {
  const path = annotationsPath(mockupsDir, name);
  return withSpecLock(mockupsDir, name, async (_write, stamp) =>
    (await exists(mockupDirectory(mockupsDir, name)))
      ? run({ mockupsDir, name, stamp, path })
      : { kind: "no_mockup" },
  );
}

/** The version `note` is pinned on, `newest` for a note written before versions. */
function pinnedOn(
  note: StoredAnnotation,
  newest: number | undefined,
): number | undefined {
  return note.version ?? newest;
}

/** The number version `id` shows in `ids`, a version moved from the history kept outside the mockup named by its number there, or undefined when it shows none. */
function numberIn(ids: VersionIds, id: number | undefined): number | undefined {
  if (id === undefined) return undefined;
  const moved = ids.legacyIds.get(id);
  return (
    ids.numberOf.get(id) ??
    (moved === undefined ? undefined : ids.numberOf.get(moved))
  );
}

/** Whether the customer answered on `note` after `at`: a proposal of the AI made before then did not read it, though a merge of two branches can bring it back. */
function isAnsweredSince(note: StoredAnnotation, at: string): boolean {
  return (note.messages ?? []).some(
    (message) =>
      message.from === "customer" && Date.parse(message.at) > Date.parse(at),
  );
}

/**
 * `note` with the numbers its versions show, which it stores by id, and
 * where it is in `tree` now; as stored when its block or page is gone. A
 * version the history does not show, deleted or on another branch, is left
 * out, and so is a proposal of the AI the customer answered since.
 */
function located(
  note: StoredAnnotation,
  tree: BlockTree | undefined,
  ids: VersionIds,
): MockupAnnotation {
  const {
    version: _version,
    resolvedVersion: _resolved,
    proposal,
    ...served
  } = note;
  const version = numberIn(ids, pinnedOn(note, ids.newest));
  const resolvedVersion = numberIn(ids, note.resolvedVersion);
  const pinned = {
    ...served,
    ...(proposal && !isAnsweredSince(note, proposal.at) && { proposal }),
    ...(version !== undefined && { version }),
    ...(resolvedVersion !== undefined && { resolvedVersion }),
  };
  const site = tree ? locateAnchor(tree, note.anchor) : undefined;
  return site ? { ...pinned, ...site } : pinned;
}

/** The spec of a mockup as it is written now, however wrong, or undefined when it holds no object. */
async function currentTree(
  mockupsDir: string,
  name: MockupName,
): Promise<BlockTree | undefined> {
  return viewOf((await readSpecSource(mockupsDir, name))?.spec);
}

/**
 * A note as the AI reads it: `pointer` is the spec JSON pointer of its block
 * now, or of its page for a note on a page, and `node` is that block as the
 * spec holds it. A note on a page has no `node`, and a note whose block or
 * page was removed has neither.
 */
export type AnnotationInSpec = MockupAnnotation & {
  pointer?: string;
  node?: Json;
};

/** `note` with the pointer and the node of what it is on in `spec`. */
function inSpec(
  note: MockupAnnotation,
  spec: JsonObject | undefined,
  tree: BlockTree | undefined,
): AnnotationInSpec {
  if (note.path !== undefined && spec) {
    const node = specValueAt(spec, note.path);
    return node === undefined ? note : { ...note, pointer: note.path, node };
  }
  const page = tree?.pages.findIndex((entry) => entry?.id === note.page);
  return note.page !== undefined && page !== undefined && page >= 0
    ? { ...note, pointer: jsonPointer(["pages", page]) }
    : note;
}

/** The notes of a mockup placed in its spec now, and that spec, or undefined when the mockup does not exist. */
async function readPlaced(
  name: MockupName,
  mockupsDir: string,
): Promise<
  | {
      notes: MockupAnnotation[];
      spec: JsonObject | undefined;
      tree: BlockTree | undefined;
    }
  | undefined
> {
  if (!(await exists(mockupDirectory(mockupsDir, name)))) return undefined;
  const file = await readAnnotationsFile(annotationsPath(mockupsDir, name));
  const spec = (await readSpecSource(mockupsDir, name))?.spec;
  const tree = viewOf(spec);
  const ids = await versionIds(mockupsDir, name);
  return {
    notes: file.annotations.map((note) => located(note, tree, ids)),
    spec,
    tree,
  };
}

/**
 * The annotations of a mockup, oldest first, each placed where its block or
 * page is in the spec now, or undefined when the mockup does not exist. A
 * note on a page has a `page` and no `path`; a note whose block or page was
 * removed has neither.
 */
export async function listAnnotations(
  name: MockupName,
  mockupsDir = defaultMockupsDir(),
): Promise<MockupAnnotation[] | undefined> {
  const placed = await readPlaced(name, mockupsDir);
  return placed?.notes.map((note) => onDrawnPage(placed.tree, note));
}

/**
 * The annotations of a mockup as {@link listAnnotations} lists them, each
 * with the pointer and the node of what it is on, read from the same spec,
 * and its `page` the spec page that holds it.
 */
export async function listAnnotationsInSpec(
  name: MockupName,
  mockupsDir = defaultMockupsDir(),
): Promise<AnnotationInSpec[] | undefined> {
  const placed = await readPlaced(name, mockupsDir);
  return placed?.notes.map((note) => inSpec(note, placed.spec, placed.tree));
}

/**
 * The notes pinned on the version `seq` of a mockup, resolved ones included,
 * each placed where its block or page is in `spec`, the spec of that version.
 * Undefined when the mockup does not exist.
 */
export async function listVersionAnnotations(
  name: MockupName,
  seq: number,
  spec: JsonObject,
  mockupsDir = defaultMockupsDir(),
): Promise<MockupAnnotation[] | undefined> {
  if (!(await exists(mockupDirectory(mockupsDir, name)))) return undefined;
  const file = await readAnnotationsFile(annotationsPath(mockupsDir, name));
  const ids = await versionIds(mockupsDir, name);
  const tree = viewOf(spec);
  return file.annotations
    .filter((note) => numberIn(ids, pinnedOn(note, ids.newest)) === seq)
    .map((note) => onDrawnPage(tree, located(note, tree, ids)));
}

/**
 * How many notes are pinned on each version of a mockup, resolved ones
 * included. A version with none has no entry.
 */
export async function countAnnotationsByVersion(
  name: MockupName,
  mockupsDir = defaultMockupsDir(),
): Promise<ReadonlyMap<number, number>> {
  const file = await readAnnotationsFile(annotationsPath(mockupsDir, name));
  const ids = await versionIds(mockupsDir, name);
  const counts = new Map<number, number>();
  for (const note of file.annotations) {
    const version = numberIn(ids, pinnedOn(note, ids.newest));
    if (version !== undefined) {
      counts.set(version, (counts.get(version) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The anchor of `place` in the spec `held` holds. A place on a page needs the
 * page alone, whatever other issues the spec has. A place on a node anchors on
 * its block, stamping an id on the spec when the block needs one.
 */
export async function anchorPlace(
  held: Held,
  place: AnnotationPlace,
): Promise<Anchoring> {
  const { page, path } = place;
  if (path === undefined) {
    const anchor = { page };
    if (isHeldOutsideSpec(page)) return { kind: "anchored", anchor };
    const tree = await currentTree(held.mockupsDir, held.name);
    if (tree) {
      return locateAnchor(tree, anchor)
        ? { kind: "anchored", anchor }
        : { kind: "no_node" };
    }
  }
  const file = await readSpecFile(held.mockupsDir, held.name);
  if (file.kind === "missing") return { kind: "no_node" };
  if (file.kind === "refused") {
    return { kind: "spec_invalid", errors: [unreadableIssue(file.reason)] };
  }
  const read = parseSpec(file.text);
  if (!read.ok) return { kind: "spec_invalid", errors: read.issues };
  if (path === undefined) return { kind: "no_node" };
  const anchored = anchorSite(read.spec, { page, path });
  if (!anchored) return { kind: "no_node" };
  if (locateBlock(read.spec, anchored.anchor)?.path !== path) {
    return { kind: "ambiguous" };
  }
  if (anchored.stamp) await held.stamp(file.text, [anchored.stamp]);
  return { kind: "anchored", anchor: anchored.anchor };
}

async function servedNow(
  held: Held,
  note: StoredAnnotation,
): Promise<MockupAnnotation> {
  const tree = await currentTree(held.mockupsDir, held.name);
  const ids = await versionIds(held.mockupsDir, held.name);
  return onDrawnPage(tree, located(note, tree, ids));
}

async function create(
  held: Held,
  draft: AnnotationDraft,
): Promise<AnnotationCreation> {
  const file = await readAnnotationsFile(held.path);
  const anchored = await anchorPlace(held, draft);
  if (anchored.kind !== "anchored") return anchored;
  const version = (await versionIds(held.mockupsDir, held.name)).newest;
  const note: StoredAnnotation = {
    id: randomBytes(ID_BYTES).toString("base64url"),
    anchor: anchored.anchor,
    offset: draft.offset,
    text: draft.text,
    status: "open",
    createdAt: new Date().toISOString(),
    ...(version !== undefined && { version }),
    ...(draft.state !== undefined && { state: draft.state }),
  };
  await writeAnnotationsFile(held.path, {
    annotations: [...file.annotations, note],
  });
  return { kind: "created", annotation: await servedNow(held, note) };
}

/**
 * Adds an open annotation, pinned on the newest version of the mockup, at the draft's place in the current spec: on the
 * page `page` when the draft has no `path`, else on the block of the node at
 * `path`. When that node and its ancestors have no id, a fresh one is stamped
 * on the node in `spec.json`, whatever other issues the spec has. Answers why
 * when it cannot: the mockup does not exist, nothing is there, the node's ids
 * cannot tell it apart from another node, or the spec does not parse. Writes
 * to one mockup run one at a time, so concurrent calls keep every annotation.
 */
export async function createAnnotation(
  name: MockupName,
  draft: AnnotationDraft,
  mockupsDir = defaultMockupsDir(),
): Promise<AnnotationCreation> {
  return lockedAnnotations(mockupsDir, name, (held) => create(held, draft));
}

/**
 * `annotation` with `change`, pinned on `newest` when it was written before
 * versions. A resolved note keeps the time and version of its first
 * resolution; an open one has neither.
 */
export function withStatusAndText(
  annotation: StoredAnnotation,
  change: Pick<AnnotationPatch, "status" | "text">,
  newest: number | undefined,
): StoredAnnotation {
  const { resolvedAt, resolvedVersion, ...rest } = annotation;
  const next = {
    ...rest,
    ...change,
    ...(rest.version === undefined &&
      newest !== undefined && { version: newest }),
  };
  if (next.status === "open") return next;
  const version = resolvedVersion ?? newest;
  return {
    ...next,
    resolvedAt: resolvedAt ?? new Date().toISOString(),
    ...(version !== undefined && { resolvedVersion: version }),
  };
}

/** The status each outcome leaves a customer's comment in. */
const STATUS_AFTER: Record<ReplyOutcome, "open" | "resolved"> = {
  fixed: "resolved",
  refused: "resolved",
  planned: "open",
  question: "open",
};

/**
 * `note` with the team's `reply` at the end of its conversation, not sent
 * yet, and the status its outcome leaves it in. The proposal of the AI goes:
 * the user sent their reply in its place.
 */
function withReply(
  note: StoredAnnotation,
  { text, outcome }: AnnotationReply,
  newest: number | undefined,
): StoredAnnotation {
  const { proposal: _proposal, ...rest } = note;
  const replied: StoredAnnotation = {
    ...rest,
    messages: [
      ...(note.messages ?? []),
      {
        id: randomBytes(ID_BYTES).toString("base64url"),
        from: "team",
        text,
        at: new Date().toISOString(),
        ...(outcome && { outcome }),
      },
    ],
  };
  return outcome
    ? withStatusAndText(replied, { status: STATUS_AFTER[outcome] }, newest)
    : replied;
}

async function update(
  held: Held,
  id: string,
  patch: AnnotationPatch,
): Promise<AnnotationUpdate> {
  const file = await readAnnotationsFile(held.path);
  const index = file.annotations.findIndex((note) => note.id === id);
  if (index < 0) return { kind: "no_annotation" };
  const { place, reply, ...change } = patch;
  const note = file.annotations[index];
  if (reply && !isCustomerNote(note)) return { kind: "not_customer" };
  const rewords = change.text !== undefined || change.status !== undefined;
  if (isCustomerNote(note) && rewords) {
    return { kind: "customer_words" };
  }
  const { newest } = await versionIds(held.mockupsDir, held.name);
  let updated = withStatusAndText(note, change, newest);
  if (reply) updated = withReply(updated, reply, newest);
  if (place) {
    const anchored = await anchorPlace(held, place);
    if (anchored.kind !== "anchored") return anchored;
    const { state: _drawn, ...pinned } = updated;
    updated = {
      ...pinned,
      anchor: anchored.anchor,
      offset: place.offset,
      ...(newest !== undefined && { version: newest }),
      ...(place.state !== undefined && { state: place.state }),
    };
  }
  await writeAnnotationsFile(held.path, {
    ...file,
    annotations: file.annotations.map((note, position) =>
      position === index ? updated : note,
    ),
  });
  return { kind: "updated", annotation: await servedNow(held, updated) };
}

/**
 * Changes an annotation's text or status, or pins it at another place, which
 * anchors it, on the newest version, as {@link createAnnotation} does. `resolvedAt` and
 * `resolvedVersion` are set while it is resolved. A reply goes on a customer's
 * comment alone: `fixed` and `refused` resolve it, `planned` and `question`
 * open it, and a reply with no outcome keeps its status. A customer's comment
 * takes no new text or status. Answers why when it cannot: the mockup or the annotation does
 * not exist, the place is refused, a reply is on a note of the team, or a text or a status is on a customer's comment, which changes nothing.
 */
export async function updateAnnotation(
  name: MockupName,
  id: string,
  patch: AnnotationPatch,
  mockupsDir = defaultMockupsDir(),
): Promise<AnnotationUpdate> {
  return lockedAnnotations(mockupsDir, name, (held) => update(held, id, patch));
}

/**
 * Removes an annotation for good. False when the mockup or the annotation
 * does not exist.
 */
export async function deleteAnnotation(
  name: MockupName,
  id: string,
  mockupsDir = defaultMockupsDir(),
): Promise<boolean> {
  const deleted = await lockedAnnotations(mockupsDir, name, async (held) => {
    const file = await readAnnotationsFile(held.path);
    const kept = file.annotations.filter((note) => note.id !== id);
    if (kept.length === file.annotations.length) return false;
    await writeAnnotationsFile(held.path, { ...file, annotations: kept });
    return true;
  });
  return deleted === true;
}
