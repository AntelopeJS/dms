import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { z } from "zod";
import { getAuthConfig } from "../../../config";

const CIPHER = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const KEY_INFO = "antelopejs-dms:member-ai-credentials:v1";
const SEPARATOR = ".";
const PART_COUNT = 3;

function key(): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      getAuthConfig().jwtSecret,
      Buffer.alloc(0),
      KEY_INFO,
      KEY_BYTES,
    ),
  );
}

/** Encrypts `value`, a `schema` value, as JSON under the key `auth.jwtSecret` derives: `iv.tag.ciphertext`, in base64url. */
export function encryptPayload<T>(schema: z.ZodType<T>, value: T): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER, key(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(schema.parse(value)), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(SEPARATOR);
}

/**
 * Decrypts what {@link encryptPayload} made and checks it against `schema`.
 *
 * @returns The value, or `undefined` when the payload is malformed, does not
 * fit `schema`, or was encrypted under another `auth.jwtSecret`
 */
export function decryptPayload<T>(
  payload: string,
  schema: z.ZodType<T>,
): T | undefined {
  const parts = payload.split(SEPARATOR);
  if (parts.length !== PART_COUNT) return undefined;
  const [iv, tag, ciphertext] = parts.map((part) =>
    Buffer.from(part, "base64url"),
  );
  try {
    const decipher = createDecipheriv(CIPHER, key(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const parsed = schema.safeParse(JSON.parse(plain.toString("utf8")));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
