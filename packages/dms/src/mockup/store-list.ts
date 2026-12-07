import { lstat, readdir } from "node:fs/promises";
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
import type { RegularFileRead } from "../utils";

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
  /** Why `spec.json` does not read, when it does not: the mockup lists with no pages, and can still be deleted or written over. */
  unreadable?: string;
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
  /** A mockup's spec as it reads. */
  readSpec: (name: MockupName) => Promise<RegularFileRead>;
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

/** A spec as it reads and when its entry changed, or undefined when the spec does not exist. */
async function specFile(
  listing: MockupListing,
  name: MockupName,
): Promise<
  | { read: Exclude<RegularFileRead, { kind: "missing" }>; updatedAt: string }
  | undefined
> {
  const read = await listing.readSpec(name);
  if (read.kind === "missing") return undefined;
  try {
    const { mtime } = await lstat(
      join(mockupDirectory(listing.mockupsDir, name), SPEC_FILE),
    );
    return { read, updatedAt: mtime.toISOString() };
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
  const openCount = await openComments(listing.mockupsDir, name);
  if (file.read.kind === "refused") {
    return {
      name,
      pages: 0,
      openComments: openCount,
      updatedAt: file.updatedAt,
      unreadable: file.read.reason,
      status: "draft",
    };
  }
  const text = file.read.text;
  const { title, pages, source, built } = readSummaryFields(text);
  const base: MockupSummaryBase = {
    name,
    pages: pages.length,
    openComments: openCount,
    updatedAt: file.updatedAt,
  };
  const capturedAt = await currentCaptureUpdatedAt(
    listing.mockupsDir,
    name,
    text,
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

/** The summary of `name`, or undefined when one of its files does not read, so one mockup never fails the list. */
async function readableSummary(
  listing: MockupListing,
  name: MockupName,
  reads: BuilderReads | undefined,
): Promise<MockupSummary | undefined> {
  try {
    return await summary(listing, name, reads);
  } catch {
    return undefined;
  }
}

/**
 * Every mockup whose directory holds a spec, the one changed last first and
 * by name among those changed at the same time. A spec that does not read
 * lists as {@link MockupSummaryBase.unreadable}; a mockup whose other files
 * fail the summary is left out, and a mockups folder that does not list
 * lists none.
 */
export async function listMockups(
  listing: MockupListing,
): Promise<MockupSummary[]> {
  let names: string[];
  try {
    names = await readdir(listing.mockupsDir);
  } catch {
    return [];
  }
  const reads = listing.livePages && new BuilderReads(listing.livePages);
  const summaries = await Promise.all(
    names.map(async (raw) => {
      const name = parseMockupName(raw);
      return name ? readableSummary(listing, name, reads) : undefined;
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
  const read = await listing.readSpec(name);
  if (read.kind === "missing") return undefined;
  if (read.kind === "refused" || !listing.livePages) return [];
  const reads = new BuilderReads(listing.livePages);
  await recordSourceVersions(listing.mockupsDir, name, reads);
  const reread = await listing.readSpec(name);
  return outOfSyncPages(
    readSummaryFields(reread.kind === "text" ? reread.text : read.text).pages,
    reads,
  );
}
