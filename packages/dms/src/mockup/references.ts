import { mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { z } from "zod";

/** The folder of a mockup that holds the files its author attached as references. */
export const REFERENCES_DIRECTORY = "references";

/** The extensions a reference file may have, lower case, with their dot. */
export const REFERENCE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".pdf",
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".docx",
  ".xlsx",
]);

const BYTES_PER_MIB = 1024 * 1024;

/** How many reference files one create takes. */
export const MAX_REFERENCE_FILES = 10;

/** The decoded size of one reference file, in bytes: 25 MiB. */
export const MAX_REFERENCE_BYTES = 25 * BYTES_PER_MIB;

/**
 * The most a create body may weigh: the base64 of {@link MAX_REFERENCE_FILES}
 * files of {@link MAX_REFERENCE_BYTES} each (4 characters per 3 bytes, each
 * file padded to a multiple of 4) plus 1 MiB for the JSON around them.
 * `@antelopejs/interface-api` reads 1 MiB without it.
 */
export const MAX_CREATE_BODY_BYTES =
  MAX_REFERENCE_FILES * Math.ceil(MAX_REFERENCE_BYTES / 3) * 4 + BYTES_PER_MIB;

/** The longest file name a reference is saved under, extension included. */
const MAX_FILE_NAME_LENGTH = 100;

/** The most UTF-8 bytes a file name takes on the common file systems. */
const MAX_FILE_NAME_BYTES = 255;

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const BASE64_GROUP = 4;
const SEPARATORS = /[\\/]/u;
const LAST_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;
const UNSAFE_CHARACTERS = /[<>:"|?*]/gu;
const LEADING_DOTS = /^\.+/u;
const EMPTY_NAME_STEM = "file";

/** A reference file as the request sends it: its name and its bytes in base64. */
export const referenceSchema = z
  .object({
    name: z.string().min(1),
    data: z
      .string()
      .regex(BASE64_PATTERN, "data must be valid base64")
      .refine((data) => data.length % BASE64_GROUP === 0, {
        message: "data must be padded base64",
      }),
  })
  .strict();

/** A reference file as saved: a safe name and its bytes. */
export interface ReferenceFile {
  name: string;
  bytes: Buffer;
}

/** Why a request's references were refused. */
export interface ReferenceIssue {
  message: string;
}

function isControl(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code <= LAST_CONTROL_CODE || code === DELETE_CODE;
}

/** `stem` cut on a whole character so that `stem` and the ASCII `end` make a file name within both caps. */
function cappedName(stem: string, end: string): string {
  let kept = "";
  for (const character of stem) {
    const name = `${kept}${character}${end}`;
    if (
      name.length > MAX_FILE_NAME_LENGTH ||
      Buffer.byteLength(name) > MAX_FILE_NAME_BYTES
    ) {
      break;
    }
    kept += character;
  }
  return `${kept}${end}`;
}

/**
 * The safe file name of `raw`: its last path segment, with control
 * characters, leading dots and characters Windows refuses taken out, trimmed,
 * capped in length with its extension kept; undefined when nothing is left or
 * its extension is not one of {@link REFERENCE_EXTENSIONS}.
 */
export function safeReferenceName(raw: string): string | undefined {
  const segment = raw.split(SEPARATORS).pop() ?? "";
  const cleaned = segment
    .replace(/./gsu, (character) => (isControl(character) ? "" : character))
    .replace(UNSAFE_CHARACTERS, "_")
    .trim()
    .replace(LEADING_DOTS, "")
    .trim();
  const extension = extname(cleaned).toLowerCase();
  if (!REFERENCE_EXTENSIONS.has(extension)) return undefined;
  const stem = cleaned
    .slice(0, cleaned.length - extension.length)
    .trim()
    .replace(/\.+$/u, "");
  return cappedName(stem || EMPTY_NAME_STEM, extension);
}

/** `name`, or `<stem>-2<ext>`, `<stem>-3<ext>`… the first one `taken` does not hold, compared without case. */
function uniqueName(name: string, taken: Set<string>): string {
  const extension = extname(name);
  const stem = basename(name, extension);
  let candidate = name;
  for (let attempt = 2; taken.has(candidate.toLowerCase()); attempt++) {
    candidate = cappedName(stem, `-${attempt}${extension}`);
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

/**
 * The files `references` hold, decoded and named safely: a name colliding with
 * an earlier one gets `-2`, `-3`… before its extension. Refused with the
 * reason when there are too many files, one is too big, or a name has no safe
 * form with an allowed extension.
 */
export function parseReferences(
  references: ReadonlyArray<z.infer<typeof referenceSchema>>,
): { ok: true; files: ReferenceFile[] } | { ok: false; issue: ReferenceIssue } {
  if (references.length > MAX_REFERENCE_FILES) {
    return refused(`at most ${MAX_REFERENCE_FILES} reference files`);
  }
  const taken = new Set<string>();
  const files: ReferenceFile[] = [];
  for (const reference of references) {
    const safe = safeReferenceName(reference.name);
    if (!safe) {
      return refused(
        `reference "${reference.name.slice(0, MAX_FILE_NAME_LENGTH)}" needs a name ending in ${[...REFERENCE_EXTENSIONS].join(", ")}`,
      );
    }
    const bytes = Buffer.from(reference.data, "base64");
    if (bytes.length > MAX_REFERENCE_BYTES) {
      return refused(
        `reference "${safe}" is over ${MAX_REFERENCE_BYTES / BYTES_PER_MIB} MiB`,
      );
    }
    files.push({ name: uniqueName(safe, taken), bytes });
  }
  return { ok: true, files };
}

function refused(message: string) {
  return { ok: false, issue: { message } } as const;
}

/**
 * Saves `files` under `<mockupDirectory>/references/`. A file already there is
 * never overwritten: the folder is the one a create just claimed.
 */
export async function writeReferences(
  mockupDirectory: string,
  files: readonly ReferenceFile[],
): Promise<void> {
  if (!files.length) return;
  const folder = join(mockupDirectory, REFERENCES_DIRECTORY);
  await mkdir(folder);
  await Promise.all(
    files.map(({ name, bytes }) =>
      writeFile(join(folder, name), bytes, { flag: "wx" }),
    ),
  );
}
