import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isPng, isWebp } from "../utils/image-signatures";
import { type FirstPageDrawing, firstPageDrawing } from "./capture-drawing";
import {
  CAPTURE_BASENAME,
  CAPTURE_RECORD_FILE,
  MISSING_FILE,
  mockupDirectory,
  parseFsError,
  writeAtomically,
} from "./files";
import type { MockupName } from "./model";

/** The largest image a mockup keeps of its first page. */
export const MAX_CAPTURE_BYTES = 4 * 1024 * 1024;

interface CaptureFormat {
  extension: string;
  contentType: string;
  matches: (bytes: Buffer) => boolean;
}

/** The formats a browser encodes a capture in: WebP, and PNG where it has no WebP encoder. */
const CAPTURE_FORMATS: readonly CaptureFormat[] = [
  { extension: "webp", contentType: "image/webp", matches: isWebp },
  { extension: "png", contentType: "image/png", matches: isPng },
];

const recordSchema = z.object({
  page: z.string(),
  drawing: z.string(),
  design: z.string(),
});

/** What the image of a mockup shows: its first page, drawn with the design whose fingerprint `design` is. */
export interface CaptureShows extends FirstPageDrawing {
  design: string;
}

/** The image a mockup keeps of its first page. */
export interface StoredCapture {
  bytes: Buffer;
  contentType: string;
  /** When the image was written. */
  updatedAt: Date;
}

function fileOf(
  mockupsDir: string,
  name: MockupName,
  format: CaptureFormat,
): string {
  return join(
    mockupDirectory(mockupsDir, name),
    `${CAPTURE_BASENAME}.${format.extension}`,
  );
}

function recordFile(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), CAPTURE_RECORD_FILE);
}

/** What the mockup's image shows, as its last upload recorded; undefined when no upload did. */
async function readRecord(
  mockupsDir: string,
  name: MockupName,
): Promise<CaptureShows | undefined> {
  try {
    const text = await readFile(recordFile(mockupsDir, name), "utf8");
    const record = recordSchema.safeParse(JSON.parse(text));
    return record.success ? record.data : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/** The newest of `captures`, which holds two only while a write replaces one format with the other. */
function newest<Capture extends { updatedAt: Date }>(
  captures: readonly (Capture | undefined)[],
): Capture | undefined {
  return captures
    .flatMap((capture) => capture ?? [])
    .sort(
      (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
    )[0];
}

/** When the mockup's captured image was written, or undefined when it has none. */
export async function captureUpdatedAt(
  mockupsDir: string,
  name: MockupName,
): Promise<Date | undefined> {
  const found = await Promise.all(
    CAPTURE_FORMATS.map(async (format) => {
      try {
        const { mtime } = await stat(fileOf(mockupsDir, name, format));
        return { updatedAt: mtime };
      } catch (error) {
        if (parseFsError(error).code === MISSING_FILE) return undefined;
        throw error;
      }
    }),
  );
  return newest(found)?.updatedAt;
}

/**
 * When the mockup's image was written, or undefined when it has none or no
 * longer shows the first page of `spec`, the text of its `spec.json`, drawn
 * with the design whose fingerprint is `design`: an image no upload recorded
 * counts as not showing it.
 */
export async function currentCaptureUpdatedAt(
  mockupsDir: string,
  name: MockupName,
  spec: string,
  design: string,
): Promise<Date | undefined> {
  const [shown, current] = await Promise.all([
    readRecord(mockupsDir, name),
    captureUpdatedAt(mockupsDir, name),
  ]);
  const drawn = firstPageDrawing(spec);
  const matches =
    shown &&
    drawn &&
    shown.page === drawn.page &&
    shown.drawing === drawn.drawing &&
    shown.design === design;
  return matches ? current : undefined;
}

/** The captured image of a mockup, or undefined when it has none. */
export async function readCapture(
  mockupsDir: string,
  name: MockupName,
): Promise<StoredCapture | undefined> {
  const found = await Promise.all(
    CAPTURE_FORMATS.map(async (format): Promise<StoredCapture | undefined> => {
      const path = fileOf(mockupsDir, name, format);
      try {
        const [bytes, { mtime }] = await Promise.all([
          readFile(path),
          stat(path),
        ]);
        return { bytes, contentType: format.contentType, updatedAt: mtime };
      } catch (error) {
        if (parseFsError(error).code === MISSING_FILE) return undefined;
        throw error;
      }
    }),
  );
  return newest(found);
}

/**
 * Keeps `bytes` as the mockup's captured image, in the format its first
 * bytes name, removes the image of the other format, and records that it
 * shows `shown`. The record goes first and returns last, so an interrupted
 * write leaves an image no record vouches for. False, with nothing written,
 * when the bytes are neither a WebP nor a PNG.
 */
export async function writeCapture(
  mockupsDir: string,
  name: MockupName,
  bytes: Buffer,
  shown: CaptureShows,
): Promise<boolean> {
  const format = CAPTURE_FORMATS.find(({ matches }) => matches(bytes));
  if (!format) return false;
  await rm(recordFile(mockupsDir, name), { force: true });
  await writeAtomically(fileOf(mockupsDir, name, format), bytes);
  await Promise.all(
    CAPTURE_FORMATS.filter((other) => other !== format).map((other) =>
      rm(fileOf(mockupsDir, name, other), { force: true }),
    ),
  );
  await writeAtomically(recordFile(mockupsDir, name), JSON.stringify(shown));
  return true;
}
