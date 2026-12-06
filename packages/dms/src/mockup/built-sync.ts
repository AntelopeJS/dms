import type { PageSummary } from "@antelopejs/interface-dms-builder";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { type LivePages, resolvePageRef } from "./live-page";

/** What the mockup list reads of the builder: the pages and each page's version. */
export type PageReader = Pick<LivePages, "listPages" | "pageStructure">;

/** Where a built page stands against the live page it was built into. */
export interface BuiltPageSync {
  /** The spec page linked to the live page, when one is. */
  pageId?: string;
  /** Whether the live page's version is no longer the one the linked spec page records. */
  changed: boolean;
}

const linkedPageSchema = z.object({
  id: z.string(),
  livePage: z.object({ ref: z.string(), version: z.string() }),
});

type LinkedPage = z.infer<typeof linkedPageSchema>;

/** The spec pages linked to a live page, in spec order. */
function linkedPagesOf(specPages: readonly unknown[]): LinkedPage[] {
  return specPages.flatMap((page) => {
    const read = linkedPageSchema.safeParse(page);
    return read.success ? [read.data] : [];
  });
}

/** One listing's reads of the builder, each made once however many mockups ask. */
export class BuilderReads {
  private pageList: Promise<readonly PageSummary[]> | undefined;
  private readonly versions = new Map<string, Promise<string | undefined>>();

  constructor(private readonly reader: PageReader) {}

  /** The project's pages, or none when the builder cannot list them. */
  pages(): Promise<readonly PageSummary[]> {
    this.pageList ??= this.reader.listPages().catch((error: unknown) => {
      Logging.Warn(
        "[DMS] mockup list: the project's pages cannot be read",
        error,
      );
      return [];
    });
    return this.pageList;
  }

  /** The current version of page `ref`, or undefined when the builder cannot read it. */
  version(ref: string): Promise<string | undefined> {
    let read = this.versions.get(ref);
    if (!read) {
      read = this.reader.pageStructure(ref).then(
        (result) => (result.ok ? result.data.version : undefined),
        () => undefined,
      );
      this.versions.set(ref, read);
    }
    return read;
  }
}

/**
 * Where the page a mockup built at `path` stands: changed when the spec page
 * linked to it records a version the page no longer has. A page no spec page
 * is linked to, or that the builder cannot read, never reads as changed.
 */
export async function builtPageSync(
  path: string,
  specPages: readonly unknown[],
  reads: BuilderReads | undefined,
): Promise<BuiltPageSync> {
  const linkedPages = linkedPagesOf(specPages);
  if (!reads || linkedPages.length === 0) return { changed: false };
  const ref = resolvePageRef(path, await reads.pages());
  const linked = linkedPages.find((page) => page.livePage.ref === ref);
  if (ref === undefined || !linked) return { changed: false };
  const current = await reads.version(ref);
  return {
    pageId: linked.id,
    changed: current !== undefined && current !== linked.livePage.version,
  };
}

/**
 * The ids of the spec pages whose linked live page no longer has the version
 * the spec page records, in spec order. A page the builder cannot read is
 * never listed.
 */
export async function outOfSyncPages(
  specPages: readonly unknown[],
  reads: BuilderReads,
): Promise<string[]> {
  const linkedPages = linkedPagesOf(specPages);
  const changed = await Promise.all(
    linkedPages.map(async ({ livePage }) => {
      const current = await reads.version(livePage.ref);
      return current !== undefined && current !== livePage.version;
    }),
  );
  return linkedPages.flatMap((page, index) =>
    changed[index] ? [page.id] : [],
  );
}
