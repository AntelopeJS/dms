import { ownValue } from "../utils/own-value";
import { HTTPResult } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  DeleteFile,
  FileExists,
  type FileMetadata,
  GetFileMetadata,
  isStagedKey,
  PromoteFile,
  stripStagingPrefix,
} from "@antelopejs/interface-file-storage";
import type {
  AttachmentSaveRequest,
  AttachmentSaveResult,
} from "@antelopejs/interface-dms/attachments";
import { assertNativeFileAccess } from "./access";
import {
  isNull,
  isObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  findConstraintViolation,
  findScriptableViolation,
  rejectUpload,
} from "./constraints";
import { holdsOtherContent } from "./file-content";
import { isFileNotFoundError } from "./file-not-found";
import { type AttachmentReference, collectAttachments } from "./fields";
import {
  attachmentId,
  denyAttachment,
  findAttachment,
  loadAttachment,
  shareAttachment,
} from "./registry";
import { readStoredClaims } from "./stored-claims";

const BAD_REQUEST = 400;

/**
 * The canonical key of a submitted reference and its stored metadata. A
 * reference whose bytes never reached storage (an upload that failed or never
 * ran) is the client's to fix, so it is refused as a bad request rather than
 * surfacing the storage error and its key.
 */
async function storedReference(ref: AttachmentReference) {
  try {
    const key = isStagedKey(ref.key)
      ? (await PromoteFile(ref.key, ref.field.storage)).resourceKey
      : ref.key;
    return { key, metadata: await GetFileMetadata(key, ref.field.storage) };
  } catch (error) {
    if (isFileNotFoundError(error))
      throw new HTTPResult(BAD_REQUEST, "$dms.refusals.upload.file_not_stored");
    throw error;
  }
}

function assertConstraints(
  metadata: FileMetadata,
  reference: AttachmentReference,
): void {
  if (findConstraintViolation(reference.field.constraints, metadata))
    denyAttachment();
}

/** Refuses a newly uploaded file whose type or content the field does not take. */
async function assertUploadedContent(
  { mimetype }: FileMetadata,
  key: string,
  { field }: AttachmentReference,
): Promise<void> {
  const violation = findScriptableViolation(field.constraints, { mimetype });
  if (violation) rejectUpload(violation);
  if (await holdsOtherContent(mimetype, key, field.storage))
    rejectUpload({
      message: "$dms.refusals.upload.content_mismatch",
      params: { mimetype },
    });
}

/** The stored file a reference names, whichever field holds it. */
function idOf({ key, field }: AttachmentReference): string {
  return attachmentId(key, field.storage);
}

/**
 * Marks as shared each submitted file that was saved before and that this document did not hold,
 * such as one a duplicated row copies. {@link cleanRemoved} then keeps it, whichever document
 * drops it first.
 */
async function shareTakenFiles(
  { fields, before }: AttachmentSaveRequest,
  submitted: AttachmentReference[],
): Promise<void> {
  const own = new Set(collectAttachments(fields, before).map(idOf));
  for (const ref of submitted.filter((item) => !own.has(idOf(item)))) {
    const isNew =
      isStagedKey(ref.key) &&
      !(await FileExists(stripStagingPrefix(ref.key), ref.field.storage));
    if (!isNew) await shareAttachment(ref.key, ref.field.storage);
  }
}

async function validateReference(
  request: AttachmentSaveRequest,
  ref: AttachmentReference,
): Promise<void> {
  const attachment = await loadAttachment(ref.key, ref.field.storage);
  const owner = readStoredClaims(attachment.claimsJson);
  const principal = await assertNativeFileAccess(request.context, owner, false);
  if (
    principal.tenantId !== attachment.tenantId ||
    !owner.componentId ||
    !request.componentIds.includes(owner.componentId) ||
    owner.visibility !== (ref.field.visibility || "private")
  )
    denyAttachment();
}

async function prepareReferences(
  request: AttachmentSaveRequest,
): Promise<AttachmentReference[]> {
  const submitted = collectAttachments(request.fields, request.submitted);
  for (const ref of collectAttachments(request.fields, request.before))
    await validateReference(request, ref);
  for (const ref of submitted) await validateReference(request, ref);
  return submitted;
}

/** A container of the submitted value: its keys and values, and the copy that receives them remapped. */
interface PendingCopy {
  keys: string[];
  values: unknown[];
  copy: object;
}

/**
 * Replaces the field `key` of `document` by a copy in which each string that
 * names a promoted file is its canonical key. Walks with an explicit stack and
 * allocates no promise per node, so the memory it holds follows the size of
 * the value and never its depth.
 */
function remapField(
  document: AttachmentSaveRequest["submitted"],
  key: string,
  map: Map<string, string>,
): void {
  const pending: PendingCopy[] = [
    { keys: [key], values: [ownValue(document, key)], copy: document },
  ];
  for (let node = pending.pop(); node; node = pending.pop()) {
    for (const [index, name] of node.keys.entries()) {
      const item = node.values[index];
      let remapped = item;
      if (isString(item)) remapped = map.get(item) ?? item;
      else if (item && isObject(item)) {
        const copy = Array.isArray(item) ? Array.from(item) : {};
        const source = Array.isArray(copy) ? copy : item;
        pending.push({
          keys: Object.keys(source),
          values: Object.values(source),
          copy,
        });
        remapped = copy;
      }
      Object.defineProperty(node.copy, name, {
        value: remapped,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
}

async function promoteReferences(
  request: AttachmentSaveRequest,
  refs: AttachmentReference[],
) {
  const document = { ...request.submitted };
  for (const field of request.fields) {
    const mapping = new Map<string, string>();
    for (const ref of refs.filter((ref) => ref.field.id === field.id)) {
      const { key, metadata } = await storedReference(ref);
      assertConstraints(metadata, ref);
      if (isStagedKey(ref.key)) await assertUploadedContent(metadata, key, ref);
      mapping.set(ref.key, key);
    }
    if (Object.hasOwn(document, field.key))
      remapField(document, field.key, mapping);
  }
  return document;
}

async function cleanRemoved(
  request: AttachmentSaveRequest,
  document: AttachmentSaveResult<unknown>["document"],
) {
  const kept = new Set(collectAttachments(request.fields, document).map(idOf));
  for (const ref of collectAttachments(request.fields, request.before)) {
    try {
      if (kept.has(idOf(ref))) continue;
      const attachment = await findAttachment(ref.key, ref.field.storage);
      if (!attachment || attachment.shared) continue;
      await DeleteFile(ref.key, ref.field.storage);
    } catch (error) {
      Logging.Error("Native file cleanup failed", error);
    }
  }
}

/** The deepest nesting of arrays and objects a submitted file field may have, the body itself counted. */
const MAX_BODY_DEPTH = 64;

/**
 * Refuses a submitted file field that nests arrays and objects deeper than
 * {@link MAX_BODY_DEPTH}, before the recursive walks over it can overflow the
 * stack. Walks with an explicit stack, so it is safe at any depth.
 *
 * @throws HTTPResult 400 when a field is nested too deep.
 */
function assertBodyDepth(request: AttachmentSaveRequest): void {
  const pending = request.fields.map((field) => ({
    value: ownValue(request.submitted, field.key),
    depth: 2,
  }));
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (!isObject(node.value) || isNull(node.value)) continue;
    if (node.depth > MAX_BODY_DEPTH)
      throw new HTTPResult(BAD_REQUEST, {
        message: "$dms.refusals.body.too_deep",
        params: { maxDepth: MAX_BODY_DEPTH },
      });
    for (const item of Object.values(node.value))
      pending.push({ value: item, depth: node.depth + 1 });
  }
}

/**
 * Failed saves retain promoted objects: another save may already reference
 * them. A submitted file field nested more than {@link MAX_BODY_DEPTH} levels
 * deep is refused with HTTP 400 before any file is touched.
 */
export async function SaveComponentFiles<T>(
  request: AttachmentSaveRequest,
  save: (
    promoted: AttachmentSaveRequest["submitted"],
  ) => Promise<AttachmentSaveResult<T>>,
): Promise<T> {
  assertBodyDepth(request);
  const refs = await prepareReferences(request);
  await shareTakenFiles(request, refs);
  const saved = await save(await promoteReferences(request, refs));
  await cleanRemoved(request, saved.document);
  return saved.result;
}
