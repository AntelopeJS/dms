import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { MISSING_FILE, parseFsError } from "./files";
import { HistoryFolders } from "./history-folder";
import { withHistory } from "./history-legacy";
import {
  contentOf,
  freshId,
  historyDirectory,
  type History,
  versionFolders,
} from "./history-lineage";
import {
  keepPicture,
  type PictureDigest,
  pictureFiles,
  pictureSchema,
  readPicture,
  viewPictures,
  type ViewPicture,
} from "./history-views";
import type { JsonObject } from "./json";
import type { MockupName } from "./model";

/** The folder of a history that keeps what was sent of its versions. */
const SENT_FOLDER = "sent";

/** The folder of a history that keeps the images of the pages sent, each named by the digest of its bytes. */
const IMAGES_FOLDER = "images";

/** How a customer received a version: the PDF export of an earlier DMS, which a history still holds, or the customer file. */
const SENT_VIAS = ["pdf", "customer-file"] as const;
export type SentVia = (typeof SENT_VIAS)[number];

const digestSchema = z.string().regex(/^[0-9a-f]{40}$/);

/** One sending of a version: when, how, and the image of each page sent, by page id, named by its digest. */
const sentSchema = z.object({
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  at: z.string(),
  via: z.enum(SENT_VIAS),
  /** The space whose customer file it was, absent when the file held every space. */
  space: z.string().optional(),
  /** The image of each page sent: its PNG in a sending made before the pages were drawn ahead, else the thumbnail of its picture. */
  pages: z.record(z.string(), digestSchema),
  /** The picture of each page sent, as the customer file showed it; absent from a sending made before the pages were drawn ahead. */
  pictures: z.record(z.string(), pictureSchema).optional(),
});
type StoredSending = z.infer<typeof sentSchema>;

/** One sending of a version as the list shows it. */
export type MockupVersionSending = Omit<StoredSending, "id" | "version">;

const sentFolders = new HistoryFolders(sentSchema);

/** What was sent of each version of `history`, oldest first, by the id of the version. */
export async function sendingsOf(
  history: History,
): Promise<Map<number, MockupVersionSending[]>> {
  const byVersion = new Map<number, MockupVersionSending[]>();
  const files = await sentFolders.files(join(history.folder, SENT_FOLDER));
  const sendings = [...files.values()].flatMap(({ value }) => value ?? []);
  for (const { id: _id, version, ...sending } of sendings.sort(
    (left, right) => left.id - right.id,
  )) {
    byVersion.set(version, [...(byVersion.get(version) ?? []), sending]);
  }
  return byVersion;
}

/** The newest version of `history` whose spec is `spec`, with the number it shows. */
function versionWith(
  history: History,
  spec: JsonObject,
): { id: number; number: number } | undefined {
  for (const { version, number } of [...history.shown].reverse()) {
    if (isDeepStrictEqual(contentOf(history, version.id)?.spec, spec)) {
      return { id: version.id, number };
    }
  }
  return undefined;
}

/** The two images of the picture of a page sent, WebP or JPEG, and the height the diagram draws it at. */
export interface SentPicture {
  thumbnail: Uint8Array;
  full: Uint8Array;
  height: number;
}

/** Keeps the images of `pictures` in the images folder of `history`, each named by the digest of its bytes once; answers the picture of each page whose images are WebP or JPEG. */
async function keptPictures(
  history: History,
  pictures: ReadonlyMap<string, SentPicture>,
): Promise<Record<string, ViewPicture>> {
  const kept: Record<string, ViewPicture> = {};
  for (const [page, { thumbnail, full, height }] of pictures) {
    const small = await keepPicture(history.folder, thumbnail);
    const large = await keepPicture(history.folder, full);
    if (small && large) kept[page] = { thumbnail: small, full: large, height };
  }
  return kept;
}

/**
 * Seals the newest version of `name` whose spec is `spec`, as an export does
 * before it draws that spec: no later write folds into it, so the version the
 * export marks sent once it ends still holds what it drew. Answers the number
 * that version shows, or undefined when no version has that spec. Callers
 * hold the spec lock of `name`.
 */
export function sealDrawnVersion(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
): Promise<number | undefined> {
  return withHistory(mockupsDir, name, async (history) => {
    const drawn = versionWith(history, spec);
    const version = drawn && history.versions.get(drawn.id);
    if (!version) return undefined;
    if (!version.sealed) {
      await versionFolders.write(history.folder, { ...version, sealed: true });
    }
    return drawn.number;
  });
}

/** What a customer received: how, and the picture of each page sent, by page id. */
export interface Sending {
  via: SentVia;
  pictures: ReadonlyMap<string, SentPicture>;
  /** The space the customer file held, when it held one. */
  space?: string;
  /** When it was sent; now by default. */
  at?: Date;
}

/**
 * Marks the version of `name` whose spec is `spec`, the newest one that has
 * it, as sent to a customer, and keeps the pictures sent of its pages in its
 * history. An image is named by the digest of its bytes, so a page sent
 * unchanged again keeps the image it had. Each sending is a file of its own,
 * so two branches that send never write the same one. Answers the number the
 * version shows, or undefined when no version has that spec.
 */
export function markSent(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  { via, pictures, space, at = new Date() }: Sending,
): Promise<number | undefined> {
  return withHistory(mockupsDir, name, async (history) => {
    const sent = versionWith(history, spec);
    if (!sent) return undefined;
    const kept = await keptPictures(history, pictures);
    const folder = join(history.folder, SENT_FOLDER);
    const taken = new Set((await sentFolders.files(folder)).keys());
    await sentFolders.write(folder, {
      id: freshId(taken, at),
      version: sent.id,
      at: at.toISOString(),
      via,
      ...(space !== undefined && { space }),
      pages: Object.fromEntries(
        Object.entries(kept).map(([page, picture]) => [
          page,
          picture.thumbnail,
        ]),
      ),
      pictures: kept,
    });
    return sent.number;
  });
}

/** The image of a page sent of `name` whose bytes digest to `digest`, a PNG or the image of a picture, with its type, or undefined when there is none. */
export async function readSentImage(
  mockupsDir: string,
  name: MockupName,
  digest: string,
): Promise<{ bytes: Buffer; type: string } | undefined> {
  if (!digestSchema.safeParse(digest).success) return undefined;
  const folder = historyDirectory(mockupsDir, name);
  try {
    return {
      bytes: await readFile(join(folder, IMAGES_FOLDER, `${digest}.png`)),
      type: "image/png",
    };
  } catch (error) {
    if (parseFsError(error).code !== MISSING_FILE) throw error;
  }
  return readPicture(folder, digest);
}

/** Every picture a sending of the history in `historyFolder` names, by its digest; undefined while a sending file does not read, as a merge conflict leaves it. */
async function sentPictures(
  historyFolder: string,
): Promise<Set<PictureDigest> | undefined> {
  const digests = new Set<PictureDigest>();
  for (const { value } of (
    await sentFolders.files(join(historyFolder, SENT_FOLDER))
  ).values()) {
    if (!value) return undefined;
    for (const { thumbnail, full } of Object.values(value.pictures ?? {})) {
      digests.add(thumbnail);
      digests.add(full);
    }
  }
  return digests;
}

/**
 * Deletes each picture of the history in `historyFolder` that no view shows,
 * no sending names and `keep` does not name: what a draw left when it was
 * overtaken or failed. Deletes none while a view or a sending file does not
 * read, as a merge conflict leaves it, so its pictures are there once it is
 * fixed. The PNGs of older sendings are no pictures, and stay.
 */
export async function removeUnusedPictures(
  historyFolder: string,
  keep: ReadonlySet<PictureDigest> = new Set(),
): Promise<void> {
  const shown = await viewPictures(historyFolder);
  const sent = shown && (await sentPictures(historyFolder));
  if (!shown || !sent) return;
  const used = new Set([...keep, ...shown, ...sent]);
  for (const [digest, path] of await pictureFiles(historyFolder)) {
    if (!used.has(digest)) await rm(path, { force: true });
  }
}
