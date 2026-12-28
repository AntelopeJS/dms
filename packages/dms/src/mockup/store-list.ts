import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { listAnnotations } from "./annotations";
import {
  BuilderReads,
  builtRelations,
  type PageReader,
} from "./built-relation";
import { type CardImages, cardImages } from "./capture";
import { firstPageDrawing } from "./capture-drawing";
import {
  MISSING_FILE,
  mockupDirectory,
  parseFsError,
  SPEC_FILE,
} from "./files";
import {
  type MockupBuiltLink,
  type MockupName,
  type MockupSource,
  parseMockupName,
  specSchema,
} from "./model";
import { parseSpecObject, projectDefinitions } from "./source";
import { readSummaryFields } from "./summary-fields";
import type { RegularFileRead } from "../utils";
import type { CompositionDefinitions } from "../utils/named-compositions";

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
  /** The images of the first page, one per colour scheme that has one. */
  captures: CardImages;
  /** Why `spec.json` does not read, when it does not: the mockup lists with no pages, and can still be deleted or written over. */
  unreadable?: string;
  /** Each page that copies or extends a page the app built, in spec order: Sync from build is offered on each. */
  relatedPages: MockupRelatedPage[];
}

/** A page of a mockup that copies or extends a built page, and how it stands against it. */
export interface MockupRelatedPage {
  id: string;
  title: string;
  built: MockupBuiltLink;
}

/** One mockup as `GET /api/mockup` lists it. */
export type MockupSummary = MockupSummaryBase &
  (
    | { status: "draft" }
    | {
        status: "built";
        builtAt: string;
        /** Each page's dashboard path, titled by the path when it has no title. */
        builtPages: Array<{ path: string; title: string }>;
      }
  );

/** What listing the mockups of a directory reads from. */
export interface MockupListing {
  mockupsDir: string;
  /** Without it, as when the builder is off, every related page reads as `builder_off`. */
  livePages?: PageReader;
  /** A mockup's spec as it reads. */
  readSpec: (name: MockupName) => Promise<RegularFileRead>;
}

/** What the pages of a mockup are drawn with of the design system, as the design routes' fingerprint answers it. */
export type DesignFingerprint = (name: MockupName) => Promise<string>;

/** What listing the mockups reads: the files, and the design and the DMS version each one's images must be drawn with to be current. */
interface MockupList extends MockupListing {
  fingerprint: DesignFingerprint;
  dmsVersion: string;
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
  listing: MockupList,
  name: MockupName,
  reads: BuilderReads | undefined,
  definitions: CompositionDefinitions,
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
      captures: {},
      unreadable: file.read.reason,
      relatedPages: [],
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
    captures: await cardImages(listing.mockupsDir, name, {
      drawn: firstPageDrawing(text, definitions),
      design: await listing.fingerprint(name),
      dms: listing.dmsVersion,
    }),
    relatedPages: await relatedPagesOf(name, text, reads),
  };
  if (title !== undefined) base.title = title;
  if (source !== undefined) base.source = source;
  if (!built) return { ...base, status: "draft" };
  return {
    ...base,
    status: "built",
    builtAt: built.at,
    builtPages: built.pages.map((page) => ({
      path: page.path,
      title: page.title?.trim() || page.path,
    })),
  };
}

/** The pages of the spec at `text` related to a built page, with their relation; none when the spec does not pass its schema. */
async function relatedPagesOf(
  name: MockupName,
  text: string,
  reads: BuilderReads | undefined,
): Promise<MockupRelatedPage[]> {
  const spec = specSchema.safeParse(parseSpecObject(text));
  if (!spec.success) return [];
  const titles = new Map(spec.data.pages.map((page) => [page.id, page.title]));
  return [...(await builtRelations(name, spec.data, reads))].map(
    ([id, built]) => ({ id, title: titles.get(id) ?? id, built }),
  );
}

/** The summary of `name`, or undefined when one of its files does not read, so one mockup never fails the list. */
async function readableSummary(
  listing: MockupList,
  name: MockupName,
  reads: BuilderReads | undefined,
  definitions: CompositionDefinitions,
): Promise<MockupSummary | undefined> {
  try {
    return await summary(listing, name, reads, definitions);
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
  listing: MockupList,
): Promise<MockupSummary[]> {
  let names: string[];
  try {
    names = await readdir(listing.mockupsDir);
  } catch {
    return [];
  }
  const reads =
    listing.livePages &&
    new BuilderReads(listing.livePages, listing.mockupsDir);
  const definitions = await projectDefinitions(listing.mockupsDir);
  const summaries = await Promise.all(
    names.map(async (raw) => {
      const name = parseMockupName(raw);
      return name
        ? readableSummary(listing, name, reads, definitions)
        : undefined;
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
