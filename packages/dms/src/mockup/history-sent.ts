import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";
import { HistoryFolders, stampOf } from "./history-folder";
import { withHistory } from "./history-legacy";
import {
  contentOf,
  freshId,
  historyDirectory,
  type History,
  versionFolders,
} from "./history-lineage";
import type { JsonObject } from "./json";
import type { MockupName } from "./model";

/** The folder of a history that keeps what was sent of its versions. */
const SENT_FOLDER = "sent";

/** The folder of a history that keeps the images of the pages sent, each named by the digest of its bytes. */
const IMAGES_FOLDER = "images";

/** How a customer received a version: the PDF export, the customer file, or the file published for the staging. */
const SENT_VIAS = ["pdf", "customer-file", "staging"] as const;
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
  pages: z.record(z.string(), digestSchema),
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

/** Keeps `images` in the images folder of `history`, each named by the digest of its bytes once; answers the digest of each, by page. */
async function keptImages(
  history: History,
  images: ReadonlyMap<string, Buffer>,
): Promise<Record<string, string>> {
  const folder = join(history.folder, IMAGES_FOLDER);
  const pages: Record<string, string> = {};
  for (const [page, bytes] of images) {
    const digest = createHash("sha1").update(bytes).digest("hex");
    const path = join(folder, `${digest}.png`);
    if ((await stampOf(path)) === undefined) {
      await mkdir(folder, { recursive: true });
      await writeAtomically(path, bytes);
    }
    pages[page] = digest;
  }
  return pages;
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

/** What a customer received: how, and the PNG image of each page sent, by page id. */
export interface Sending {
  via: SentVia;
  images: ReadonlyMap<string, Buffer>;
  /** The space the customer file held, when it held one. */
  space?: string;
  /** When it was sent; now by default. */
  at?: Date;
}

/**
 * Marks the version of `name` whose spec is `spec`, the newest one that has
 * it, as sent to a customer, and keeps the images sent of its pages. An image
 * is named by the digest of its bytes, so a page sent unchanged again keeps
 * the image it had. Each sending is a file of its own, so two branches that
 * send never write the same one. Answers the number the version shows, or
 * undefined when no version has that spec.
 */
export function markSent(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  { via, images, space, at = new Date() }: Sending,
): Promise<number | undefined> {
  return withHistory(mockupsDir, name, async (history) => {
    const sent = versionWith(history, spec);
    if (!sent) return undefined;
    const pages = await keptImages(history, images);
    const folder = join(history.folder, SENT_FOLDER);
    const taken = new Set((await sentFolders.files(folder)).keys());
    await sentFolders.write(folder, {
      id: freshId(taken, at),
      version: sent.id,
      at: at.toISOString(),
      via,
      ...(space !== undefined && { space }),
      pages,
    });
    return sent.number;
  });
}

/** The PNG image of a page sent of `name` whose bytes digest to `digest`, or undefined when there is none. */
export async function readSentImage(
  mockupsDir: string,
  name: MockupName,
  digest: string,
): Promise<Buffer | undefined> {
  if (!digestSchema.safeParse(digest).success) return undefined;
  try {
    return await readFile(
      join(historyDirectory(mockupsDir, name), IMAGES_FOLDER, `${digest}.png`),
    );
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}
