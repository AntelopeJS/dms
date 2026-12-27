import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type FileContent = string | Buffer;

const TEMPORARY_NAME_BYTES = 6;

export function toBytes(content: FileContent): Buffer {
  return Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
}

/** Best effort: the write's own failure is the one worth reporting, not this one. */
function discardTemporary(temporaryPath: string): void {
  try {
    fs.rmSync(temporaryPath, { force: true });
  } catch {}
}

/**
 * Writes to a temporary file beside the target, then renames it over the
 * target: the dev server watching the layer never reads a half-written file,
 * and a failed write leaves the previous content in place.
 */
export function writeFileAtomically(
  filePath: string,
  bytes: Buffer,
  mode?: number,
): void {
  const suffix = randomBytes(TEMPORARY_NAME_BYTES).toString("hex");
  const temporaryPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${suffix}.tmp`,
  );
  try {
    fs.writeFileSync(temporaryPath, bytes, { mode });
    if (mode !== undefined) {
      fs.chmodSync(temporaryPath, mode);
    }
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    discardTemporary(temporaryPath);
    throw error;
  }
}

/**
 * Writes a file with {@link writeFileAtomically}. One that exists is replaced where its links lead,
 * keeps its permissions, and is refused when they do not let it be written.
 */
export function replaceFile(filePath: string, content: FileContent): void {
  const bytes = toBytes(content);
  if (!fs.existsSync(filePath)) {
    writeFileAtomically(filePath, bytes);
    return;
  }
  const target = fs.realpathSync(filePath);
  fs.accessSync(target, fs.constants.W_OK);
  writeFileAtomically(target, bytes, fs.statSync(target).mode);
}
