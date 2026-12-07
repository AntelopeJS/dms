import { isString } from "#dms-core/app/utils/type-check";
import type { MockupReference } from "./manage";

const BYTES_PER_MIB = 1024 * 1024;

/** The most files a new mockup takes as references. */
export const MAX_REFERENCE_FILES = 10;
/** The most bytes one reference file holds. */
export const MAX_REFERENCE_BYTES = 5 * BYTES_PER_MIB;
/** The most bytes the reference files of a new mockup hold together. */
export const MAX_REFERENCES_BYTES = 15 * BYTES_PER_MIB;
/** The extensions the create API stores, lower case, without the dot. */
export const REFERENCE_EXTENSIONS: readonly string[] = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "pdf",
  "txt",
  "md",
  "csv",
  "json",
  "docx",
  "xlsx",
];

/** Why a file was not attached. */
export type ReferenceProblem =
  | { kind: "type"; name: string }
  | { kind: "size"; name: string }
  | { kind: "count"; name: string }
  | { kind: "total"; name: string };

/** The files a mockup holds once `incoming` is offered, and the ones that were refused. */
export interface ReferenceCheck {
  files: File[];
  problems: ReferenceProblem[];
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

function problemOf(
  held: readonly File[],
  heldBytes: number,
  file: File,
): ReferenceProblem | undefined {
  const { name } = file;
  if (!REFERENCE_EXTENSIONS.includes(extensionOf(name))) {
    return { kind: "type", name };
  }
  if (file.size > MAX_REFERENCE_BYTES) return { kind: "size", name };
  if (held.length >= MAX_REFERENCE_FILES) return { kind: "count", name };
  if (heldBytes + file.size > MAX_REFERENCES_BYTES) {
    return { kind: "total", name };
  }
  return undefined;
}

/**
 * Adds `incoming` to the `held` files in order, refusing each file the create
 * API would refuse: an extension it does not store, one file over
 * {@link MAX_REFERENCE_BYTES}, an eleventh file, or a total over
 * {@link MAX_REFERENCES_BYTES}. A refused file does not stop the next one.
 */
export function addReferences(
  held: readonly File[],
  incoming: readonly File[],
): ReferenceCheck {
  const files = [...held];
  const problems: ReferenceProblem[] = [];
  let bytes = files.reduce((total, file) => total + file.size, 0);
  for (const file of incoming) {
    const problem = problemOf(files, bytes, file);
    if (problem) {
      problems.push(problem);
      continue;
    }
    files.push(file);
    bytes += file.size;
  }
  return { files, problems };
}

/** Reads `file` as the base64 the create API takes: its content, with no `data:` prefix. */
export function readReference(file: File): Promise<MockupReference> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const { result } = reader;
      if (!isString(result)) {
        reject(new Error(`${file.name} could not be read`));
        return;
      }
      resolve({ name: file.name, data: result.slice(result.indexOf(",") + 1) });
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error(`${file.name} could not be read`));
    reader.readAsDataURL(file);
  });
}

const BYTES_PER_KIB = 1024;

/** A size as the files list shows it: "12 KB", "1.4 MB". */
export function formatReferenceSize(bytes: number): string {
  if (bytes < BYTES_PER_MIB) {
    return `${Math.max(1, Math.round(bytes / BYTES_PER_KIB))} KB`;
  }
  return `${(bytes / BYTES_PER_MIB).toFixed(1)} MB`;
}

/** The `accept` list of a file input that offers the stored extensions. */
export const REFERENCE_ACCEPT = REFERENCE_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(",");
