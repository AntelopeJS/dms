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

const extensionSchema = z.object({
  id: z.string(),
  extends: z.string(),
  sourceVersion: z.string().optional(),
  livePage: z.unknown().optional(),
});

/** A spec page that extends a page of the app, and the version of that page it was last in sync with. */
export interface Extension {
  /** The page's place in the spec. */
  index: number;
  id: string;
  /** The full id of the page it extends. */
  target: string;
  /** Undefined until the extension is first read against the built page. */
  sourceVersion: string | undefined;
}

/** The extension `page` is, or undefined for a page that extends none or is linked to a live page of its own. */
function extensionOf(page: unknown, index: number): Extension | undefined {
  const read = extensionSchema.safeParse(page);
  if (!read.success || read.data.livePage !== undefined) return undefined;
  return {
    index,
    id: read.data.id,
    target: read.data.extends,
    sourceVersion: read.data.sourceVersion,
  };
}

/** The spec pages that extend a page of the app, in spec order. */
export function extensionsOf(specPages: readonly unknown[]): Extension[] {
  return specPages.flatMap((page, index) => extensionOf(page, index) ?? []);
}

/** The full id of a built page, which a page that extends it names: its category's, then its own. */
export function fullIdOf(page: PageSummary): string {
  return page.category ? `${page.category}.${page.id}` : page.id;
}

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

  /** The ref of the built page whose full id is `fullId`, or undefined when the project has none. */
  async refOf(fullId: string): Promise<string | undefined> {
    return (await this.pages()).find((page) => fullIdOf(page) === fullId)?.ref;
  }

  /** The current version of the built page `fullId`, or undefined when the builder has or cannot read none. */
  async versionOfId(fullId: string): Promise<string | undefined> {
    const ref = await this.refOf(fullId);
    return ref === undefined ? undefined : this.version(ref);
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
 * The ids of the spec pages whose built page no longer has the version the
 * spec page records, in spec order: the live page a page is linked to, or the
 * page an extension extends. A page the builder cannot read, and an extension
 * that records no version yet, are never listed.
 */
export async function outOfSyncPages(
  specPages: readonly unknown[],
  reads: BuilderReads,
): Promise<string[]> {
  const listed = await Promise.all(
    specPages.map(async (page, index): Promise<string[]> => {
      const linked = linkedPageSchema.safeParse(page);
      const extension = extensionOf(page, index);
      const [id, recorded, current] = linked.success
        ? [
            linked.data.id,
            linked.data.livePage.version,
            await reads.version(linked.data.livePage.ref),
          ]
        : extension?.sourceVersion === undefined
          ? []
          : [
              extension.id,
              extension.sourceVersion,
              await reads.versionOfId(extension.target),
            ];
      return id !== undefined && current !== undefined && current !== recorded
        ? [id]
        : [];
    }),
  );
  return listed.flat();
}
