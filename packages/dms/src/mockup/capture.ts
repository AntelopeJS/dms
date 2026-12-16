import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isPng, isWebp } from "../utils/image-signatures";
import type { FirstPageDrawing } from "./capture-drawing";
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

/** The colour schemes a card image is drawn in, one image each. */
export const CARD_SCHEMES = ["light", "dark"] as const;

/** A colour scheme of the dashboard. */
export type CardScheme = (typeof CARD_SCHEMES)[number];

/** The scheme `value` names, or undefined when it names neither. */
export function parseCardScheme(
  value: string | null | undefined,
): CardScheme | undefined {
  return CARD_SCHEMES.find((scheme) => scheme === value);
}

/**
 * The format of the card image and of its record. Raise it when the image or
 * the record changes: every image drawn under an older one then reads as
 * stale, or, for a record, as no entries.
 */
export const CARD_CAPTURE_FORMAT = 2;

const entrySchema = z.object({
  page: z.string(),
  drawing: z.string(),
  design: z.string(),
  dms: z.string(),
  locale: z.string(),
});

const recordSchema = z.object({
  format: z.literal(CARD_CAPTURE_FORMAT),
  schemes: z.object({
    light: entrySchema.optional(),
    dark: entrySchema.optional(),
  }),
});

/** What the image of one scheme shows, as the upload that wrote it recorded. */
type CaptureEntry = z.infer<typeof entrySchema>;

type CaptureEntries = Partial<Record<CardScheme, CaptureEntry>>;

/** What an upload records of the image it keeps: its first page, drawn with a design and a locale by a DMS version. */
export type CaptureShows = CaptureEntry;

/** The image a mockup keeps of its first page in one scheme. */
export interface StoredCapture {
  bytes: Buffer;
  contentType: string;
  /** When the image was written. */
  updatedAt: Date;
}

/** One scheme's card image as `GET /api/mockup` lists it. */
export interface CardImage {
  /** When the image file was written, ISO 8601; the URL's cache-buster. */
  capturedAt: string;
  /** Whether what the record says the image shows is what the mockup, its design and this DMS draw now. */
  isCurrent: boolean;
  /** The locale the record says the image was drawn in; absent when no entry vouches for the image. */
  locale?: string;
}

/** The card images of a mockup: one key per scheme that has an image. */
export type CardImages = Partial<Record<CardScheme, CardImage>>;

/** What a card image must have been drawn from to be current. */
export interface CardNow {
  /** The first page of the spec now, or undefined when the spec has none. */
  drawn: FirstPageDrawing | undefined;
  /** The design fingerprint of the mockup now. */
  design: string;
  /** The version of the running DMS. */
  dms: string;
}

/**
 * The summary of an image written at `updatedAt` that `entry` vouches for,
 * judged against `now`. An image no entry vouches for is never current.
 */
export function judgeCardImage(
  updatedAt: Date,
  entry: CaptureEntry | undefined,
  now: CardNow,
): CardImage {
  const image: CardImage = {
    capturedAt: updatedAt.toISOString(),
    isCurrent:
      entry !== undefined &&
      now.drawn !== undefined &&
      entry.page === now.drawn.page &&
      entry.drawing === now.drawn.drawing &&
      entry.design === now.design &&
      entry.dms === now.dms,
  };
  if (entry) image.locale = entry.locale;
  return image;
}

function fileOf(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme | undefined,
  format: CaptureFormat,
): string {
  const base = scheme ? `${CAPTURE_BASENAME}-${scheme}` : CAPTURE_BASENAME;
  return join(mockupDirectory(mockupsDir, name), `${base}.${format.extension}`);
}

function recordFile(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), CAPTURE_RECORD_FILE);
}

/** What each scheme's image shows, as the last uploads recorded; no entries when the record is missing, of another format, or does not parse. */
async function readEntries(
  mockupsDir: string,
  name: MockupName,
): Promise<CaptureEntries> {
  try {
    const text = await readFile(recordFile(mockupsDir, name), "utf8");
    const record = recordSchema.safeParse(JSON.parse(text));
    return record.success ? record.data.schemes : {};
  } catch (error) {
    if (error instanceof SyntaxError) return {};
    if (parseFsError(error).code === MISSING_FILE) return {};
    throw error;
  }
}

async function writeEntries(
  mockupsDir: string,
  name: MockupName,
  schemes: CaptureEntries,
): Promise<void> {
  const file = recordFile(mockupsDir, name);
  if (!CARD_SCHEMES.some((scheme) => schemes[scheme])) {
    await rm(file, { force: true });
    return;
  }
  await writeAtomically(
    file,
    JSON.stringify({ format: CARD_CAPTURE_FORMAT, schemes }),
  );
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

/** When the image of `scheme` was written, or undefined when the mockup has none in it. */
export async function captureUpdatedAt(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme,
): Promise<Date | undefined> {
  const found = await Promise.all(
    CAPTURE_FORMATS.map(async (format) => {
      try {
        const { mtime } = await stat(fileOf(mockupsDir, name, scheme, format));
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
 * The card images of a mockup, one per scheme that has an image file, each
 * judged against `now`. A scheme with no image file has no key, whatever the
 * record says; an image of the format before the schemes is never listed.
 */
export async function cardImages(
  mockupsDir: string,
  name: MockupName,
  now: CardNow,
): Promise<CardImages> {
  const entries = await readEntries(mockupsDir, name);
  const images: CardImages = {};
  await Promise.all(
    CARD_SCHEMES.map(async (scheme) => {
      const updatedAt = await captureUpdatedAt(mockupsDir, name, scheme);
      if (updatedAt) {
        images[scheme] = judgeCardImage(updatedAt, entries[scheme], now);
      }
    }),
  );
  return images;
}

/** The image of `scheme` a mockup keeps, or undefined when it has none. */
export async function readCapture(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme,
): Promise<StoredCapture | undefined> {
  const found = await Promise.all(
    CAPTURE_FORMATS.map(async (format): Promise<StoredCapture | undefined> => {
      const path = fileOf(mockupsDir, name, scheme, format);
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

/** Removes the images of `scheme`, or the bare ones of the format before the schemes when it is undefined, in every format but `except`. */
async function removeImages(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme | undefined,
  except?: CaptureFormat,
): Promise<void> {
  await Promise.all(
    CAPTURE_FORMATS.filter((format) => format !== except).map((format) =>
      rm(fileOf(mockupsDir, name, scheme, format), { force: true }),
    ),
  );
}

/**
 * Keeps `bytes` as the mockup's image of `scheme`, in the format its first
 * bytes name, removes that scheme's image of the other format and the images
 * of the format before the schemes, and records that it shows `shown`. The
 * scheme's entry goes first and returns last, so an interrupted write leaves
 * an image no entry vouches for. False, with nothing written, when the bytes
 * are neither a WebP nor a PNG. Callers hold the mockup's spec lock.
 */
export async function writeCapture(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme,
  bytes: Buffer,
  shown: CaptureShows,
): Promise<boolean> {
  const format = CAPTURE_FORMATS.find(({ matches }) => matches(bytes));
  if (!format) return false;
  const { [scheme]: replaced, ...others } = await readEntries(mockupsDir, name);
  if (replaced) await writeEntries(mockupsDir, name, others);
  await writeAtomically(fileOf(mockupsDir, name, scheme, format), bytes);
  await Promise.all([
    removeImages(mockupsDir, name, scheme, format),
    removeImages(mockupsDir, name, undefined),
  ]);
  await writeEntries(mockupsDir, name, { ...others, [scheme]: shown });
  return true;
}

/**
 * Removes the mockup's image of `scheme` and its entry, and the images of the
 * format before the schemes. The entry goes first, so an interrupted delete
 * leaves an image no entry vouches for. Nothing to remove is no error.
 * Callers hold the mockup's spec lock.
 */
export async function deleteCapture(
  mockupsDir: string,
  name: MockupName,
  scheme: CardScheme,
): Promise<void> {
  const { [scheme]: replaced, ...others } = await readEntries(mockupsDir, name);
  if (replaced) await writeEntries(mockupsDir, name, others);
  await Promise.all([
    removeImages(mockupsDir, name, scheme),
    removeImages(mockupsDir, name, undefined),
  ]);
}
