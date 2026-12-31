import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import {
  isNothingThere,
  mockupDirectory,
  parseFsError,
  writeAtomically,
} from "../files";
import { type MockupName, parseMockupName } from "../model";

/** The folder of a mockup that holds what was published for the staging: the file and its images. */
export const PUBLISHED_FOLDER = "staging";
const FILE = "file.json";
const IMAGES = "images";

/** The most a published image holds, as the export encodes a page at its own size. */
export const MAX_PUBLISHED_IMAGE_BYTES = 16 * 1024 * 1024;

/** An image of the published file, named by the SHA-1 of its bytes. */
const digestSchema = z.string().regex(/^[0-9a-f]{40}$/);
export type ImageDigest = z.infer<typeof digestSchema>;

/** The type of each image the export encodes, by the extension of its file. */
const IMAGE_TYPES: ReadonlyMap<string, string> = new Map([
  ["webp", "image/webp"],
  ["jpg", "image/jpeg"],
]);

const text = z.string().max(20_000);
const id = z.string().min(1).max(200);
const point = z.object({ x: z.number(), y: z.number() });
const pictureSchema = z.object({
  thumbnail: digestSchema,
  full: digestSchema,
  height: z.number().nonnegative(),
});
const pageSchema = z.object({
  id,
  title: text,
  section: text.optional(),
  space: id.optional(),
  picture: pictureSchema.optional(),
  stateOf: text.optional(),
});
const diagramSchema = z.object({
  frames: z.array(
    z.object({
      id,
      rect: point.extend({ width: z.number(), height: z.number() }),
    }),
  ),
  sections: z.array(point.extend({ text, width: z.number() })),
  arrows: z.array(
    z.object({
      from: id,
      to: id,
      kind: z.enum(["link", "parent"]),
      isTwoWay: z.boolean(),
      points: z.array(point),
      label: z.object({ text, at: point }).optional(),
    }),
  ),
});
const stepsSchema = z.array(z.object({ page: id, text }));
const OUTCOMES = ["fixed", "refused", "planned", "question"] as const;

/**
 * What a published file holds, read as the customer file's own data: the
 * flows, every page with its pictures, the questions sent, the versions sent
 * before, the conversations on the customer's comments with the replies sent,
 * and its words. A key outside it is dropped, and a question can be nothing
 * but open, to process or answered, so a team comment or a draft never
 * reaches the staging through it.
 */
export const publishedFileSchema = z.object({
  id: z.string().max(100),
  mockup: z.string().max(100),
  title: text,
  locale: z.string().max(35),
  replyTo: z.string().max(320),
  exportedOn: text,
  version: z.number().int().positive().optional(),
  space: z.object({ id, title: text }).optional(),
  pages: z.array(pageSchema.extend({ states: z.array(pageSchema).optional() })),
  diagram: diagramSchema,
  spaces: z.array(z.object({ id, title: text, diagram: diagramSchema })),
  flows: z.array(
    z.object({
      id,
      role: text,
      chapter: text,
      title: text,
      description: text.optional(),
      rules: z.array(text).optional(),
      steps: stepsSchema,
      branches: z
        .array(
          z.object({
            after: z.number().int(),
            when: text,
            steps: stepsSchema,
          }),
        )
        .optional(),
      spaces: z.array(id).optional(),
    }),
  ),
  questions: z.array(
    z.object({
      id: z.number().int().positive(),
      number: z.string().max(20),
      text,
      detail: text.optional(),
      addressee: text.optional(),
      link: z
        .union([z.object({ page: id }), z.object({ flow: id })])
        .optional(),
      status: z.enum(["open", "to_process", "answered"]),
      answer: text.optional(),
    }),
  ),
  versions: z.array(
    z.object({
      number: z.number().int().positive(),
      sentOn: text,
      pictures: z.record(id, pictureSchema),
    }),
  ),
  conversations: z.array(
    z.object({
      id,
      page: id.optional(),
      messages: z.array(
        z.object({
          from: z.enum(["customer", "team"]),
          text,
          outcome: z.enum(OUTCOMES).optional(),
        }),
      ),
      version: z.number().int().positive().optional(),
    }),
  ),
  texts: z.record(z.string().max(100), text),
});
export type PublishedFile = z.infer<typeof publishedFileSchema>;

/** Every image `file` shows, by its digest. */
export function imagesOf(file: PublishedFile): Set<ImageDigest> {
  const digests = new Set<ImageDigest>();
  const add = (picture: z.infer<typeof pictureSchema> | undefined) => {
    if (!picture) return;
    digests.add(picture.thumbnail);
    digests.add(picture.full);
  };
  for (const page of file.pages) {
    add(page.picture);
    for (const state of page.states ?? []) add(state.picture);
  }
  for (const version of file.versions) {
    for (const picture of Object.values(version.pictures)) add(picture);
  }
  return digests;
}

const folderOf = (mockupsDir: string, name: MockupName) =>
  join(mockupDirectory(mockupsDir, name), PUBLISHED_FOLDER);

/** What the bytes of an image are, by their first bytes: the export writes WebP, or JPEG in a browser that writes no WebP. */
function extensionOf(bytes: Uint8Array): "webp" | "jpg" | undefined {
  const head = Buffer.from(bytes.subarray(0, 12));
  if (head.subarray(0, 4).toString("latin1") === "RIFF") {
    return head.subarray(8, 12).toString("latin1") === "WEBP"
      ? "webp"
      : undefined;
  }
  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
    ? "jpg"
    : undefined;
}

/** `digest` as an image name, or undefined when it is none. */
export function parseDigest(raw: string): ImageDigest | undefined {
  const parsed = digestSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** Why an image is refused: its bytes are not the digest it was sent as, or not a WebP or JPEG picture. */
export type ImageRefusal = "digest" | "type";

/**
 * Keeps `bytes`, the image `digest` names, among the published images of
 * `name`, once. Development only: the staging writes no mockup file.
 */
export async function keepPublishedImage(
  mockupsDir: string,
  name: MockupName,
  digest: ImageDigest,
  bytes: Uint8Array,
): Promise<ImageRefusal | undefined> {
  if (createHash("sha1").update(bytes).digest("hex") !== digest) {
    return "digest";
  }
  const extension = extensionOf(bytes);
  if (!extension) return "type";
  const folder = join(folderOf(mockupsDir, name), IMAGES);
  const path = join(folder, `${digest}.${extension}`);
  if (!(await isFile(path))) {
    await mkdir(folder, { recursive: true });
    await writeAtomically(path, bytes);
  }
  return undefined;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return false;
    throw error;
  }
}

/** The file of each published image of `name`, by its digest. */
async function imageFiles(
  mockupsDir: string,
  name: MockupName,
): Promise<Map<ImageDigest, string>> {
  const folder = join(folderOf(mockupsDir, name), IMAGES);
  let entries: string[];
  try {
    entries = await readdir(folder);
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return new Map();
    throw error;
  }
  const files = new Map<ImageDigest, string>();
  for (const entry of entries) {
    const [stem, extension] = entry.split(".");
    const digest = stem === undefined ? undefined : parseDigest(stem);
    if (digest && extension && IMAGE_TYPES.has(extension)) {
      files.set(digest, join(folder, entry));
    }
  }
  return files;
}

/** The images `file` shows that `name` does not keep. */
export async function missingImages(
  mockupsDir: string,
  name: MockupName,
  file: PublishedFile,
): Promise<ImageDigest[]> {
  const kept = await imageFiles(mockupsDir, name);
  return [...imagesOf(file)].filter((digest) => !kept.has(digest));
}

/**
 * Writes `file` as what `name` publishes for the staging, then deletes each
 * kept image it no longer shows. Development only.
 */
export async function writePublished(
  mockupsDir: string,
  name: MockupName,
  file: PublishedFile,
): Promise<void> {
  const folder = folderOf(mockupsDir, name);
  await mkdir(folder, { recursive: true });
  await writeAtomically(join(folder, FILE), `${JSON.stringify(file)}\n`);
  const shown = imagesOf(file);
  for (const [digest, path] of await imageFiles(mockupsDir, name)) {
    if (!shown.has(digest)) await rm(path, { force: true });
  }
}

/**
 * The file `name` published for the staging, read through
 * {@link publishedFileSchema}; undefined when it published none, or when its
 * file does not read, which is logged.
 */
export async function readPublished(
  mockupsDir: string,
  name: MockupName,
): Promise<PublishedFile | undefined> {
  let raw: string;
  try {
    raw = await readFile(join(folderOf(mockupsDir, name), FILE), "utf8");
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return undefined;
    throw error;
  }
  try {
    const parsed = publishedFileSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
    Logging.Warn(
      `[DMS] mockup "${name}": its file for the staging does not read, so the staging does not show it: ${parsed.error.message}`,
    );
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": its file for the staging is not JSON, so the staging does not show it`,
      error,
    );
  }
  return undefined;
}

/** The mockups of `mockupsDir` that published a file for the staging, with it. */
export async function listPublished(
  mockupsDir: string,
): Promise<{ name: MockupName; file: PublishedFile }[]> {
  let entries: string[];
  try {
    entries = await readdir(mockupsDir);
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return [];
    throw error;
  }
  const names = entries.flatMap((entry) => parseMockupName(entry) ?? []);
  const files = await Promise.all(
    names.map(async (name) => ({
      name,
      file: await readPublished(mockupsDir, name),
    })),
  );
  return files.flatMap(({ name, file }) => (file ? [{ name, file }] : []));
}

/** The bytes and type of the image `digest` of the file `name` published, when that file shows it. */
export async function readPublishedImage(
  mockupsDir: string,
  name: MockupName,
  file: PublishedFile,
  digest: ImageDigest,
): Promise<{ bytes: Buffer; type: string } | undefined> {
  if (!imagesOf(file).has(digest)) return undefined;
  const path = (await imageFiles(mockupsDir, name)).get(digest);
  if (!path) return undefined;
  const type = IMAGE_TYPES.get(path.slice(path.lastIndexOf(".") + 1));
  return type === undefined ? undefined : { bytes: await readFile(path), type };
}
