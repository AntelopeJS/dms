import type { RequestContext } from "@antelopejs/interface-api";
import { InterfaceFunction } from "@antelopejs/interface-core";
import type {
  FileMetadata,
  UploadConstraints,
} from "@antelopejs/interface-file-storage";
import type { TableViewAttachmentSaveRequest } from "./internal/attachments";

/** A server-declared file field; ids must match the form's attachmentField. */
export interface AttachmentField {
  /** The `attachmentField` of the form's field. */
  id: string;
  /** Key of the document the value is stored under. */
  key: string;
  /**
   * How the value holds its files: `file` as resource keys, `image` as
   * `ImageValue` objects. Lists and nested values are searched too.
   */
  kind: "file" | "image";
  /** Name of the file storage; the default one when absent. */
  storage?: string;
  /**
   * What the file was uploaded as, `private` when absent. A file uploaded with
   * the other one is refused with a 403.
   */
  visibility?: "private" | "public";
  /** Checked on the stored file; one that breaks them is refused with a 403. */
  constraints?: UploadConstraints;
}

/** The actual saved values used to clean removed native files. */
export interface AttachmentSaveResult<T> {
  /**
   * The document as saved. A file of `before` it no longer names is deleted, so
   * return every declared attachment field.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Saved document fields are consumer-defined in this published attachment callback contract.
  document: Record<string, unknown>;
  /** What `SaveComponentFiles` answers its caller. */
  result: T;
}

/** Context supplied by an authorized server-side write route, never by its client. */
export interface AttachmentSaveRequest {
  /** The write request. Its caller's access to each file is checked again. */
  context: RequestContext;
  /**
   * Permission ids of the form's component, as `GetComponentPermissionIds`
   * answers them. A file uploaded through another component is refused with a
   * 403.
   */
  componentIds: string[];
  fields: AttachmentField[];
  /** The values the client sent, a new file named by its staging key. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Submitted component fields remain an open dictionary in the published save request.
  submitted: Record<string, unknown>;
  /** The document the server holds before the save; `{}` for a new one. */
  before: AttachmentSaveResult<unknown>["document"];
}

/**
 * Table-view proxy that promotes the files of a `new`, `edit` or `delete` route.
 * It answers nothing: the wrapper returns the wrapped route's own answer.
 * A declared attachment field that nests more than 64 levels deep (the body is
 * level 1) is refused with a 400 `{ message: "$dms.refusals.body.too_deep", params: { maxDepth: 64 } }`
 * at every depth. The attachment save path checks it, and the guard decoder
 * counts depth iteratively before any schema parse. Measured on a table-view
 * `new`, arrays and objects answered 400 from 65 levels up to 100,000.
 *
 * @internal
 */
export namespace internal {
  export const SaveTableViewAttachments =
    InterfaceFunction<
      (request: TableViewAttachmentSaveRequest) => Promise<void>
    >();
}

type AttachmentSaver = <T>(
  request: AttachmentSaveRequest,
  save: (
    promoted: AttachmentSaveRequest["submitted"],
  ) => Promise<AttachmentSaveResult<T>>,
) => Promise<T>;

/**
 * Validate native-file provenance, promote staging keys, then save once.
 * Call after write authorization with the trusted component identity and fields.
 * Staged retries require trusted provider promotion replay; canonical metadata
 * is validated before save. Failed saves never move or delete promoted objects:
 * another save may reference them. Retained objects keep their declared visibility.
 * Removed files are deleted after successful persistence; cleanup errors are logged.
 * A submitted file whose bytes never reached the storage is refused with a 400.
 * A submitted file that `before` does not hold and that a save stored already is
 * recorded as shared: no cleanup deletes it, since another document may hold it.
 * A new file declared as an image or a PDF that holds markup is refused with a 400.
 * A declared attachment field that nests more than 64 levels deep (the body is
 * level 1) is refused with a 400 `{ message: "$dms.refusals.body.too_deep", params: { maxDepth: 64 } }`
 * before any file is touched.
 */
export const SaveComponentFiles =
  // SAFETY: InterfaceFunction types the proxy from Parameters and Awaited<ReturnType> of AttachmentSaver, which erase its type parameter T to unknown. The proxy forwards the call and the implementing module's answer untouched, so it answers a T exactly when that module answers the result its save callback returned, as packages/dms's SaveComponentFiles does (saved.result).
  InterfaceFunction<AttachmentSaver>() as AttachmentSaver;

/**
 * Resolve prepared metadata for field validators; unknown references return undefined.
 *
 * @internal
 */
export const GetAttachmentValidationMetadata =
  InterfaceFunction<
    (key: string, storage?: string) => Promise<FileMetadata | undefined>
  >();
