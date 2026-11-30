const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const RIFF_SIGNATURE = Buffer.from("RIFF");
const WEBP_SIGNATURE = Buffer.from("WEBP");
const WEBP_SIGNATURE_OFFSET = 8;

/** Whether `bytes` carry `signature` at `offset`. */
export function startsWith(
  bytes: Buffer,
  signature: Buffer,
  offset = 0,
): boolean {
  return bytes.subarray(offset, offset + signature.length).equals(signature);
}

/** Whether `bytes` open with the PNG signature. */
export function isPng(bytes: Buffer): boolean {
  return startsWith(bytes, PNG_SIGNATURE);
}

/** Whether `bytes` open with a RIFF header of a WebP file. */
export function isWebp(bytes: Buffer): boolean {
  return (
    startsWith(bytes, RIFF_SIGNATURE) &&
    startsWith(bytes, WEBP_SIGNATURE, WEBP_SIGNATURE_OFFSET)
  );
}
