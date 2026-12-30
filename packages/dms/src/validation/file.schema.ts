import { z } from "zod";

import { VALIDATION_KEYS } from "./field-refusal";

const MAX_FILENAME_LENGTH = 255;
const MAX_MIMETYPE_LENGTH = 255;
const MAX_STORAGE_NAME_LENGTH = 64;
const MAX_RESOURCE_KEY_LENGTH = 1024;
const MAX_UPLOAD_TOKEN_LENGTH = 4096;

const CONTROL_CHAR_MAX = 0x1f;
const DELETE_CHAR = 0x7f;

export function isControlChar(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code <= CONTROL_CHAR_MAX || code === DELETE_CHAR;
}

function hasControlChars(value: string): boolean {
  for (const character of value) {
    if (isControlChar(character)) return true;
  }
  return false;
}

/**
 * Applies the shared path-safety rules to a string schema: reject traversal
 * sequences, absolute paths, backslashes and control characters. Used for both
 * the client-supplied upload `path` prefix and the metadata `resourceKey`, so
 * neither can escape the intended (staging) prefix or point at an absolute
 * location on a filesystem-backed storage adapter.
 */
function withPathSafety(schema: z.ZodString) {
  return schema
    .refine((value) => !value.includes(".."), VALIDATION_KEYS.unsafePath)
    .refine((value) => !value.startsWith("/"), VALIDATION_KEYS.unsafePath)
    .refine((value) => !value.includes("\\"), VALIDATION_KEYS.unsafePath)
    .refine((value) => !hasControlChars(value), VALIDATION_KEYS.unsafePath);
}

/**
 * The original filename. It is stored as metadata and may be used by a storage
 * adapter when deriving a key, so reject path separators and control characters
 * (double dots in a real name stay allowed — only separators enable traversal).
 */
const filenameSchema = z
  .string()
  .min(1)
  .max(MAX_FILENAME_LENGTH)
  .refine(
    (value) => !value.includes("/") && !value.includes("\\"),
    VALIDATION_KEYS.invalidFileName,
  )
  .refine((value) => !hasControlChars(value), VALIDATION_KEYS.invalidFileName);

const resourceKeySchema = withPathSafety(
  z.string().min(1).max(MAX_RESOURCE_KEY_LENGTH),
);

/**
 * A storage backend name. The file-storage interface exposes no runtime
 * enumeration of the configured storages, so this validates the shape only
 * (bounded length, restricted charset) rather than against a live allowlist.
 */
const storageNameSchema = z
  .string()
  .min(1)
  .max(MAX_STORAGE_NAME_LENGTH)
  .regex(/^[a-zA-Z0-9._-]+$/, VALIDATION_KEYS.invalid);

/**
 * The signed upload token minted per File/Image field when a page layout is
 * served. It carries the field's authoritative storage/path, so the presign
 * route no longer accepts a client-supplied `storage`/`path` — the client
 * cannot choose where an upload lands. Only its shape (a bounded, non-empty
 * string) is validated here; the signature is verified in the route.
 */
const uploadTokenSchema = z.string().min(1).max(MAX_UPLOAD_TOKEN_LENGTH);

export const presignBodySchema = z.object({
  filename: filenameSchema,
  size: z.number().int().nonnegative(),

  mimetype: z.string().max(MAX_MIMETYPE_LENGTH),
  uploadToken: uploadTokenSchema,
});

/**
 * Query parameters for the metadata endpoint. `resourceKey` is a server-issued
 * key (it may carry the staging prefix and slashes) and gets full path safety
 * scrutiny.
 */
export const metadataQuerySchema = z.object({
  resourceKey: resourceKeySchema,
  storage: storageNameSchema.optional(),
});
