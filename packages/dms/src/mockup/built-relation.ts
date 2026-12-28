import type {
  PageStructure,
  PageSummary,
} from "@antelopejs/interface-dms-builder";
import { Logging } from "@antelopejs/interface-core/logging";
import { servedPageIdAt } from "../implementations/dms/services";
import {
  type CompositionDefinitions,
  NO_DEFINITIONS,
} from "../utils/named-compositions";
import { diffTree, localBlockOf } from "./built-diff";
import { openOracle } from "./compile";
import { collectControllers, convertPage } from "./from-page";
import { type LivePages, readResources } from "./live-page";
import type { MockupName, MockupSpec, MockupSpecPage } from "./model";
import { leadOf, placePages } from "./places";
import { projectCompile, projectDigestOf } from "./source";
import type {
  BuiltPageUnreadable,
  MockupBuiltLink,
  MockupBuiltRelation,
  MockupLocalBlock,
  MockupPageDetail,
} from "./state";

/** What the mockups read of the builder: its pages, a page's structure, and the resources a page's blocks are bound to. */
export type PageReader = Pick<
  LivePages,
  "listPages" | "pageStructure" | "resourceStructure"
>;

const NONE: MockupBuiltRelation = { kind: "none" };
const BUILDER_OFF: BuiltPageUnreadable = {
  reason: "builder_off",
  message: "the builder is off, so the built page cannot be read",
};
const UNLISTED: BuiltPageUnreadable = {
  reason: "unreadable",
  message: "the builder cannot list the project's pages",
};
/** How many built pages, as converted at one version, are kept to compare mockup pages with. */
const CONVERTED_CACHE_SIZE = 256;

type RefRead =
  | { ok: true; ref: string | undefined }
  | { ok: false; unreadable: BuiltPageUnreadable };

type StructureRead =
  | { ok: true; structure: PageStructure }
  | { ok: false; unreadable: BuiltPageUnreadable };

/**
 * The full id of a built page, which a page that extends it names: the one the
 * app serves its route under. A page the app does not serve is named by its
 * builder category, then its own id; the builder's source scan loses the
 * categories above one declared through a helper.
 */
export function fullIdOf(page: PageSummary): string {
  const served = servedPageIdAt(page.ref);
  if (served !== undefined) return served;
  return page.category ? `${page.category}.${page.id}` : page.id;
}

/** Each built page as converted for a mockup page, by mockup, page, ref and the versions of all it is converted from: the same sources convert the same. */
const converted = new Map<string, MockupSpecPage>();

/** Reads of the builder, each made once however many pages ask for it. */
export class BuilderReads {
  private pageList: Promise<readonly PageSummary[] | undefined> | undefined;
  private readonly structures = new Map<string, Promise<StructureRead>>();
  private readonly resources = new Map<
    string,
    ReturnType<PageReader["resourceStructure"]>
  >();
  private project: ReturnType<typeof projectCompile> | undefined;

  /** `mockupsDir` names the project whose named compositions a conversion reads. */
  constructor(
    private readonly reader: PageReader,
    private readonly mockupsDir?: string,
  ) {}

  /** The ref of the built page whose full id is `fullId`, undefined when the project has none, or why the pages cannot be listed. */
  async refOf(fullId: string): Promise<RefRead> {
    this.pageList ??= this.reader.listPages().catch((error: unknown) => {
      Logging.Warn("[DMS] mockup: the project's pages cannot be read", error);
      return undefined;
    });
    const pages = await this.pageList;
    return pages
      ? { ok: true, ref: pages.find((page) => fullIdOf(page) === fullId)?.ref }
      : { ok: false, unreadable: UNLISTED };
  }

  /** The structure of page `ref`, or why it cannot be read. */
  structure(ref: string): Promise<StructureRead> {
    let read = this.structures.get(ref);
    if (!read) {
      read = this.reader.pageStructure(ref).then(
        (result): StructureRead =>
          result.ok
            ? { ok: true, structure: result.data }
            : {
                ok: false,
                unreadable:
                  result.error.code === "not_found"
                    ? {
                        reason: "not_found",
                        message: `the builder has no page ${ref}`,
                      }
                    : {
                        reason: "unreadable",
                        message: `the builder cannot read the page ${ref}: ${result.error.code}`,
                      },
              },
        (error: unknown): StructureRead => ({
          ok: false,
          unreadable: {
            reason: "unreadable",
            message: `the builder cannot read the page ${ref}: ${String(error)}`,
          },
        }),
      );
      this.structures.set(ref, read);
    }
    return read;
  }

  /** The built page `structure` converted as page `pageId` of mockup `name`, as a sync would write it. */
  async convert(
    name: MockupName,
    pageId: string,
    structure: PageStructure,
  ): Promise<MockupSpecPage> {
    const resources = await readResources(
      collectControllers(structure.blocks),
      { resourceStructure: (ref) => this.resource(ref) },
    );
    const project = await this.readProject();
    const key = JSON.stringify([
      name,
      pageId,
      structure.page.ref,
      structure.version,
      [...resources].map(([ref, { version }]) => [ref, version]),
      project && projectDigestOf(project),
    ]);
    let page = converted.get(key);
    if (!page) {
      const oracle = openOracle(name, pageId, project?.definitions);
      ({ page } = convertPage(structure, pageId, { oracle, resources }));
      converted.set(key, page);
      if (converted.size > CONVERTED_CACHE_SIZE) {
        const [oldest] = converted.keys();
        if (oldest !== undefined) converted.delete(oldest);
      }
    }
    return page;
  }

  /** The project's named compositions, none without its `mockupsDir`. */
  async definitions(): Promise<CompositionDefinitions> {
    return (await this.readProject())?.definitions ?? NO_DEFINITIONS;
  }

  private readProject(): ReturnType<typeof projectCompile> | undefined {
    if (this.mockupsDir !== undefined) {
      this.project ??= projectCompile(this.mockupsDir);
    }
    return this.project;
  }

  private resource(ref: string): ReturnType<PageReader["resourceStructure"]> {
    let read = this.resources.get(ref);
    if (!read) {
      read = this.reader.resourceStructure(ref);
      this.resources.set(ref, read);
    }
    return read;
  }
}

const PAGE_DETAILS: readonly MockupPageDetail[] = [
  "title",
  "icon",
  "description",
];

function byPointer(left: MockupLocalBlock, right: MockupLocalBlock): number {
  return left.pointer.localeCompare(right.pointer, undefined, {
    numeric: true,
  });
}

/** The relation of a page that copies a built page, at `index` in the spec. */
async function copyRelation(
  name: MockupName,
  page: MockupSpecPage & { livePage: NonNullable<MockupSpecPage["livePage"]> },
  index: number,
  reads: BuilderReads | undefined,
): Promise<MockupBuiltLink> {
  const { ref, version: recorded, recordedAt } = page.livePage;
  const unread = (unreadable: BuiltPageUnreadable): MockupBuiltLink => ({
    kind: "copy",
    ref,
    recorded,
    ...(recordedAt !== undefined && { recordedAt }),
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
    unreadable,
  });
  if (!reads) return unread(BUILDER_OFF);
  const read = await reads.structure(ref);
  if (!read.ok) return unread(read.unreadable);
  const current = read.structure.version;
  const builtChanged = current !== recorded;
  const built = await reads
    .convert(name, page.id, read.structure)
    .catch((error: unknown) => {
      Logging.Warn(
        `[DMS] mockup "${name}": the page ${ref} cannot be converted`,
        error,
      );
      return undefined;
    });
  if (!built) {
    return unread({
      reason: "unreadable",
      message: `the page ${ref} cannot be converted`,
    });
  }
  const diff = diffTree(
    page.tree,
    `/pages/${index}/tree`,
    built.tree,
    await reads.definitions(),
  );
  const details = builtChanged
    ? []
    : PAGE_DETAILS.filter((detail) => page[detail] !== built[detail]);
  const removed = builtChanged ? [] : diff.removed;
  const local = [
    ...diff.added.map((node) => localBlockOf("added", node)),
    ...(builtChanged
      ? []
      : diff.changed.map((node) => localBlockOf("changed", node))),
  ].sort(byPointer);
  return {
    kind: "copy",
    ref,
    recorded,
    ...(recordedAt !== undefined && { recordedAt }),
    current,
    builtChanged,
    editedLocally: local.length > 0 || removed.length > 0 || details.length > 0,
    localBlocks: local,
    ...(removed.length > 0 && { removedBlocks: removed }),
    ...(details.length > 0 && { changedDetails: details }),
  };
}

/** The relation of the pages that extend the built page `target`. */
async function extensionRelation(
  target: string,
  pages: readonly { page: MockupSpecPage; index: number }[],
  reads: BuilderReads | undefined,
): Promise<MockupBuiltLink> {
  const localBlocks = pages.flatMap(({ page, index }) =>
    page.tree.map((node, at) =>
      localBlockOf("added", {
        node,
        pointer: `/pages/${index}/tree/${at}`,
        key: undefined,
      }),
    ),
  );
  const versions = pages.flatMap(({ page }) => page.sourceVersion ?? []);
  const [recorded] = versions;
  const base = {
    kind: "extension" as const,
    ...(recorded !== undefined && { recorded }),
    editedLocally: localBlocks.length > 0,
    localBlocks,
  };
  if (!reads) {
    return { ...base, builtChanged: false, unreadable: BUILDER_OFF };
  }
  const found = await reads.refOf(target);
  if (!found.ok) {
    return { ...base, builtChanged: false, unreadable: found.unreadable };
  }
  const { ref } = found;
  if (ref === undefined) {
    return {
      ...base,
      builtChanged: false,
      unreadable: {
        reason: "not_found",
        message: `the builder has no page ${target}`,
      },
    };
  }
  const read = await reads.structure(ref);
  if (!read.ok) {
    return { ...base, ref, builtChanged: false, unreadable: read.unreadable };
  }
  const current = read.structure.version;
  const behind = versions.find((version) => version !== current);
  return {
    ...base,
    ref,
    ...(behind !== undefined && { recorded: behind }),
    current,
    builtChanged: behind !== undefined,
  };
}

type SpecPages = Pick<MockupSpec, "modules" | "pages">;

/** A spec page with its place in the spec's `pages`. */
interface IndexedPage {
  page: MockupSpecPage;
  index: number;
}

/** The built page a page the viewer draws copies or extends, as the spec says it. */
export type BuiltPageLink =
  | {
      kind: "copy";
      /** The copied page's builder ref. */
      ref: string;
      page: IndexedPage & {
        page: { livePage: NonNullable<MockupSpecPage["livePage"]> };
      };
    }
  | {
      kind: "extension";
      /** The extended page's full id. */
      target: string;
      /** The pages that extend it, drawn as one page. */
      pages: IndexedPage[];
    };

/**
 * The built page each page the viewer draws for `spec` copies or extends,
 * by the id of that page: a page with `livePage` copies the page it names,
 * and the pages that extend one target, drawn as one page under the first
 * one's id, extend it. A page related to none is left out.
 */
export function builtPageLinks(spec: SpecPages): Map<string, BuiltPageLink> {
  const indexOf = new Map(spec.pages.map((page, index) => [page, index]));
  const indexed = (page: MockupSpecPage): IndexedPage => ({
    page,
    index: indexOf.get(page) ?? -1,
  });
  return new Map(
    placePages(spec.modules ?? [], spec.pages).flatMap(
      (entry): [string, BuiltPageLink][] => {
        const lead = leadOf(entry);
        if (entry.kind === "extension") {
          return [
            [
              lead.id,
              {
                kind: "extension",
                target: entry.target,
                pages: entry.pages.map(indexed),
              },
            ],
          ];
        }
        const { livePage } = entry.page;
        return livePage
          ? [
              [
                lead.id,
                {
                  kind: "copy",
                  ref: livePage.ref,
                  page: {
                    ...indexed(entry.page),
                    page: { ...entry.page, livePage },
                  },
                },
              ],
            ]
          : [];
      },
    ),
  );
}

/**
 * How each page the viewer draws for `spec` stands against its built page,
 * by the id of that page (see {@link builtPageLinks}); a page related to
 * none is left out, its kind `none`. Without `reads`, as while the builder
 * is off, every related page reads as `builder_off`. This is the one reading
 * of that relation: the viewer, the Mockups page and Sync from build all
 * take it from here.
 */
export async function builtRelations(
  name: MockupName,
  spec: SpecPages,
  reads: BuilderReads | undefined,
): Promise<Map<string, MockupBuiltLink>> {
  const related = await Promise.all(
    [...builtPageLinks(spec)].map(
      async ([id, link]): Promise<[string, MockupBuiltLink]> => [
        id,
        await relationOf(name, link, reads),
      ],
    ),
  );
  return new Map(related);
}

/** The relation of page `id` of `spec`, read as {@link builtRelations} reads it: `none` when it copies or extends no built page. */
export async function builtRelationOf(
  name: MockupName,
  spec: SpecPages,
  id: string,
  reads: BuilderReads | undefined,
): Promise<MockupBuiltRelation> {
  const link = builtPageLinks(spec).get(id);
  return link ? relationOf(name, link, reads) : NONE;
}

function relationOf(
  name: MockupName,
  link: BuiltPageLink,
  reads: BuilderReads | undefined,
): Promise<MockupBuiltLink> {
  return link.kind === "extension"
    ? extensionRelation(link.target, link.pages, reads)
    : copyRelation(name, link.page.page, link.page.index, reads);
}
