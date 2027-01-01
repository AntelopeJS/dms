import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isNothingThere, parseFsError, writeAtomically } from "./files";
import { HistoryFolders, stampOf } from "./history-folder";
import type { MockupVersion } from "./history";
import { isJsonObject, type Json, toJsonObject } from "./json";

/** The folder of a history that keeps the view of each version drawn for the staging, one file per version. */
const VIEWS_FOLDER = "views";

/** The folder of a history that keeps images, each named by the digest of its bytes: the PNGs of the pages sent, and the pictures of the views. */
export const IMAGES_FOLDER = "images";

/** An image of a view, named by the SHA-1 of its bytes. */
export const pictureDigestSchema = z.string().regex(/^[0-9a-f]{40}$/);
export type PictureDigest = z.infer<typeof pictureDigestSchema>;

/** The type of each picture a view shows, by the extension of its file: the capture writes WebP, or JPEG in a browser that writes no WebP. */
const PICTURE_TYPES: ReadonlyMap<string, string> = new Map([
  ["webp", "image/webp"],
  ["jpg", "image/jpeg"],
]);

const text = z.string().max(20_000);
const id = z.string().min(1).max(200);
const point = z.object({ x: z.number(), y: z.number() });

/** A page's picture: small for the diagram and the flows, and at its own size, with the height the diagram draws it at. */
export const pictureSchema = z.object({
  thumbnail: pictureDigestSchema,
  full: pictureDigestSchema,
  height: z.number().nonnegative(),
});
export type ViewPicture = z.infer<typeof pictureSchema>;

const pageSchema = z.object({
  id,
  title: text,
  section: text.optional(),
  space: id.optional(),
  picture: pictureSchema.optional(),
  stateOf: text.optional(),
});

/** A page of a view, and each of its states. */
export const viewPageSchema = pageSchema.extend({
  states: z.array(pageSchema).optional(),
});

/** The pages laid out as the Overview lays them out, with the arrows between them. */
export const diagramSchema = z.object({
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

/** A flow of a view, each step by the picture it shows. */
export const flowSchema = z.object({
  id,
  role: text,
  chapter: text,
  title: text,
  description: text.optional(),
  rules: z.array(text).optional(),
  steps: stepsSchema,
  branches: z
    .array(
      z.object({ after: z.number().int(), when: text, steps: stepsSchema }),
    )
    .optional(),
  spaces: z.array(id).optional(),
});

/**
 * What a version shows a customer on the staging, as the Studio drew it in
 * the background: its title, its pages and states with their pictures, the
 * diagram of every page and of each space, and its flows. `content` is the
 * digest of what drew the version ({@link versionDigest}): a version that
 * changed after the draw has no view until it is drawn again. `keys` holds the input key of each page and state drawn, which a
 * later version reuses the picture of when its key is the same. A key
 * outside it is dropped, so no comment, question, summary or author of the
 * mockup ever reaches a view.
 */
export const viewSchema = z.object({
  /** The id of the version, the name of its file. */
  id: z.number().int().positive(),
  content: pictureDigestSchema,
  at: z.string(),
  title: text,
  pages: z.array(viewPageSchema),
  diagram: diagramSchema,
  spaces: z.array(z.object({ id, title: text, diagram: diagramSchema })),
  flows: z.array(flowSchema),
  keys: z.record(id, pictureDigestSchema),
});
export type MockupView = z.infer<typeof viewSchema>;

const viewFolders = new HistoryFolders(viewSchema);

/** `inner` with its keys sorted when it is an object, as `JSON.stringify` walks a value. */
function sortKeys(_key: string, inner: Json): Json {
  if (!isJsonObject(inner)) return inner;
  return Object.fromEntries(
    Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/** `value` as JSON whose object keys are sorted, so two equal values give the same text whatever order their keys were written in. */
function canonical(value: Json): string {
  return JSON.stringify(value, sortKeys);
}

/** The SHA-1 of `value` as canonical JSON. */
export function digestOfJson(value: Json): PictureDigest {
  return createHash("sha1").update(canonical(value)).digest("hex");
}

/** The digest of what draws a version: its spec, the compositions it used and its design version, which its view holds once drawn from it. */
export function versionDigest({
  spec,
  uses,
  design,
}: Pick<MockupVersion, "spec" | "uses" | "design">): PictureDigest {
  return digestOfJson(toJsonObject({ spec, uses, design }));
}

/** The view of each version of the history in `historyFolder` that has one, by the id of the version. */
export async function readViews(
  historyFolder: string,
): Promise<Map<number, MockupView>> {
  const files = await viewFolders.files(join(historyFolder, VIEWS_FOLDER));
  const views = new Map<number, MockupView>();
  for (const [version, { value }] of files) {
    if (value) views.set(version, value);
  }
  return views;
}

/** Writes `view` as the view of its version, whole or not at all. Its pictures are kept first. */
export function writeView(
  historyFolder: string,
  view: MockupView,
): Promise<void> {
  return viewFolders.write(join(historyFolder, VIEWS_FOLDER), view);
}

/** Every picture `view` shows, by its digest. */
export function picturesOf(
  view: Pick<MockupView, "pages">,
): Set<PictureDigest> {
  const digests = new Set<PictureDigest>();
  const add = (picture: ViewPicture | undefined) => {
    if (!picture) return;
    digests.add(picture.thumbnail);
    digests.add(picture.full);
  };
  for (const page of view.pages) {
    add(page.picture);
    for (const state of page.states ?? []) add(state.picture);
  }
  return digests;
}

/** What the bytes of a picture are, by their first bytes. */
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

/** Keeps `bytes` among the images of the history in `historyFolder`, named by their digest, once; undefined when they are no WebP or JPEG picture. */
export async function keepPicture(
  historyFolder: string,
  bytes: Uint8Array,
): Promise<PictureDigest | undefined> {
  const extension = extensionOf(bytes);
  if (!extension) return undefined;
  const digest = createHash("sha1").update(bytes).digest("hex");
  const folder = join(historyFolder, IMAGES_FOLDER);
  const path = join(folder, `${digest}.${extension}`);
  if ((await stampOf(path)) === undefined) {
    await mkdir(folder, { recursive: true });
    await writeAtomically(path, bytes);
  }
  return digest;
}

/** The file of each picture the history in `historyFolder` keeps, by its digest: the PNGs of the pages sent are no pictures of a view. */
async function pictureFiles(
  historyFolder: string,
): Promise<Map<PictureDigest, string>> {
  const folder = join(historyFolder, IMAGES_FOLDER);
  let entries: string[];
  try {
    entries = await readdir(folder);
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return new Map();
    throw error;
  }
  const files = new Map<PictureDigest, string>();
  for (const entry of entries) {
    const [stem = "", extension = ""] = entry.split(".");
    if (
      pictureDigestSchema.safeParse(stem).success &&
      PICTURE_TYPES.has(extension)
    ) {
      files.set(stem, join(folder, entry));
    }
  }
  return files;
}

/** The bytes and type of the picture `digest` of the history in `historyFolder`, or undefined when it keeps none. */
export async function readPicture(
  historyFolder: string,
  digest: PictureDigest,
): Promise<{ bytes: Buffer; type: string } | undefined> {
  const path = (await pictureFiles(historyFolder)).get(digest);
  const type = path && PICTURE_TYPES.get(path.slice(path.lastIndexOf(".") + 1));
  if (!path || !type) return undefined;
  try {
    return { bytes: await readFile(path), type };
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return undefined;
    throw error;
  }
}

/** Deletes each picture of the history in `historyFolder` that no view shows and `keep` does not name: what a draw left when it was overtaken or failed. Deletes none while a view file does not read, as a merge conflict leaves it, so its pictures are there once it is fixed. */
export async function removeUnusedPictures(
  historyFolder: string,
  keep: ReadonlySet<PictureDigest> = new Set(),
): Promise<void> {
  const files = await viewFolders.files(join(historyFolder, VIEWS_FOLDER));
  const shown = new Set(keep);
  for (const { value } of files.values()) {
    if (!value) return;
    for (const digest of picturesOf(value)) shown.add(digest);
  }
  for (const [digest, path] of await pictureFiles(historyFolder)) {
    if (!shown.has(digest)) await rm(path, { force: true });
  }
}
