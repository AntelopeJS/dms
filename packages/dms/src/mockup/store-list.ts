import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { listAnnotations } from "./annotations";
import {
  BuilderReads,
  type BuiltPageSync,
  builtPageSync,
  outOfSyncPages,
  type PageReader,
} from "./built-sync";
import { currentCaptureUpdatedAt } from "./capture";
import { recordSourceVersions } from "./extension-sync";
import {
  MISSING_FILE,
  mockupDirectory,
  parseFsError,
  SPEC_FILE,
} from "./files";
import { type MockupName, type MockupSource, parseMockupName } from "./model";
import { readSummaryFields } from "./summary-fields";

/** What `GET /api/mockup` lists of every mockup, drafts and built ones alike. */
interface MockupSummaryBase {
  name: MockupName;
  title?: string;
  pages: number;
  /** The annotations still open. */
  openComments: number;
  source?: MockupSource;
  /** When `spec.json` last changed, ISO 8601. */
  updatedAt: string;
  /** When the image of the first page was last written, ISO 8601; absent when the mockup has none. */
  capturedAt?: string;
}

/** One mockup as `GET /api/mockup` lists it. */
export type MockupSummary = MockupSummaryBase &
  (
    | { status: "draft" }
    | {
        status: "built";
        builtAt: string;
        /**
         * Each page's dashboard path, titled by the path when it has no
         * title, the spec page linked to it, and whether it changed since.
         */
        builtPages: Array<{ path: string; title: string } & BuiltPageSync>;
      }
  );

/** What listing the mockups of a directory reads from. */
export interface MockupListing {
  mockupsDir: string;
  /** Without it, as when the builder is off, no built page reads as changed. */
  livePages?: PageReader;
  /** The text of a mockup's spec, or undefined when it has none. */
  readSpec: (name: MockupName) => Promise<string | undefined>;
}

/** The annotations of `name` that are open; a file that cannot be read counts none. */
async function openComments(
  mockupsDir: string,
  name: MockupName,
): Promise<number> {
  try {
    const annotations = await listAnnotations(name, mockupsDir);
    return (
      annotations?.filter((annotation) => annotation.status === "open")
        .length ?? 0
    );
  } catch (error) {
    Logging.Warn(`[DMS] mockup "${name}": annotations cannot be read`, error);
    return 0;
  }
}

/** The text of a spec and when it changed, or undefined when the spec does not exist. */
async function specFile(
  listing: MockupListing,
  name: MockupName,
): Promise<{ text: string; updatedAt: string } | undefined> {
  const text = await listing.readSpec(name);
  if (text === undefined) return undefined;
  try {
    const { mtime } = await stat(
      join(mockupDirectory(listing.mockupsDir, name), SPEC_FILE),
    );
    return { text, updatedAt: mtime.toISOString() };
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/**
 * The summary of a mockup, read as much as it reads cleanly: a spec that is
 * not JSON, or a `source` or `built` that is invalid, lists with what is left.
 */
async function summary(
  listing: MockupListing,
  name: MockupName,
  reads: BuilderReads | undefined,
): Promise<MockupSummary | undefined> {
  const file = await specFile(listing, name);
  if (!file) return undefined;
  const { title, pages, source, built } = readSummaryFields(file.text);
  const base: MockupSummaryBase = {
    name,
    pages: pages.length,
    openComments: await openComments(listing.mockupsDir, name),
    updatedAt: file.updatedAt,
  };
  const capturedAt = await currentCaptureUpdatedAt(
    listing.mockupsDir,
    name,
    file.text,
  );
  if (capturedAt) base.capturedAt = capturedAt.toISOString();
  if (title !== undefined) base.title = title;
  if (source !== undefined) base.source = source;
  if (!built) return { ...base, status: "draft" };
  return {
    ...base,
    status: "built",
    builtAt: built.at,
    builtPages: await Promise.all(
      built.pages.map(async (page) => ({
        path: page.path,
        title: page.title?.trim() || page.path,
        ...(await builtPageSync(page.path, pages, reads)),
      })),
    ),
  };
}

/**
 * Every mockup whose directory holds a spec, the one changed last first and
 * by name among those changed at the same time.
 */
export async function listMockups(
  listing: MockupListing,
): Promise<MockupSummary[]> {
  let names: string[];
  try {
    names = await readdir(listing.mockupsDir);
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return [];
    throw error;
  }
  const reads = listing.livePages && new BuilderReads(listing.livePages);
  const summaries = await Promise.all(
    names.map(async (raw) => {
      const name = parseMockupName(raw);
      return name ? summary(listing, name, reads) : undefined;
    }),
  );
  return summaries
    .flatMap((entry) => entry ?? [])
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        left.name.localeCompare(right.name),
    );
}

/**
 * The ids of the pages of `name` whose live page changed since they were
 * converted or built, or whose extended page changed since the extension was
 * last in sync, or undefined when its spec does not exist. Without
 * `livePages`, none. An extension that records no version yet records the one
 * its page has now.
 */
export async function outOfSyncOf(
  listing: MockupListing,
  name: MockupName,
): Promise<string[] | undefined> {
  const text = await listing.readSpec(name);
  if (text === undefined) return undefined;
  if (!listing.livePages) return [];
  const reads = new BuilderReads(listing.livePages);
  await recordSourceVersions(listing.mockupsDir, name, reads);
  return outOfSyncPages(
    readSummaryFields((await listing.readSpec(name)) ?? text).pages,
    reads,
  );
}
