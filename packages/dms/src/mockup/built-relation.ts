import { isDeepStrictEqual } from "node:util";
import type {
  PageStructure,
  PageSummary,
} from "@antelopejs/interface-dms-builder";
import { Logging } from "@antelopejs/interface-core/logging";
import { openOracle } from "./compile";
import { collectControllers, convertPage } from "./from-page";
import { type LivePages, readResources } from "./live-page";
import type {
  MockupName,
  MockupNode,
  MockupSpec,
  MockupSpecPage,
} from "./model";
import { leadOf, placePages } from "./places";
import { projectDefinitions } from "./source";

/** What the mockups read of the builder: its pages, a page's structure, and the resources a page's blocks are bound to. */
export type PageReader = Pick<
  LivePages,
  "listPages" | "pageStructure" | "resourceStructure"
>;

/** Why the built page of a mockup page cannot be read now, so the page cannot be synced from it. */
export interface BuiltPageUnreadable {
  /** `builder_off`: the builder does not run; `not_found`: it has no such page; `unreadable`: it cannot read the page's file. */
  reason: "builder_off" | "not_found" | "unreadable";
  message: string;
}

/** A block of a mockup page that its built page does not hold as it is: syncing the page loses it. */
export interface MockupLocalBlock {
  /** The node's JSON pointer in `spec.json`. */
  pointer: string;
  type?: string;
  id?: string;
}

/** How a mockup page stands against the page the app has built. */
export type MockupBuiltRelation =
  | { kind: "none" }
  | {
      /** `copy`: the page copies a built page (`livePage`); `extension`: it adds blocks to one (`extends`). */
      kind: "copy" | "extension";
      /** The built page's builder ref; absent when the builder lists no page the extension names. */
      ref?: string;
      /** The built page's version the mockup records: `livePage.version`, or the extension's `sourceVersion`. */
      recorded?: string;
      /** The built page's version now; absent while it cannot be read. */
      current?: string;
      /** The built page moved past the recorded version. */
      builtChanged: boolean;
      /**
       * The mockup changed or extended the page: it holds a block the built
       * page lacks, or, while the built page did not change, differs from it
       * in any block, title, icon or description. Once the built page
       * changed, a block both hold differently counts as the build's change.
       */
      editedLocally: boolean;
      /** The blocks the mockup added or changed, which a sync loses, in spec order. */
      localBlocks: MockupLocalBlock[];
      /** Set while the built page cannot be read: the page cannot be synced then. */
      unreadable?: BuiltPageUnreadable;
    };

/** A related page's relation: the kinds a sync applies to. */
export type MockupBuiltLink = Exclude<MockupBuiltRelation, { kind: "none" }>;

const NONE: MockupBuiltRelation = { kind: "none" };
const BUILDER_OFF: BuiltPageUnreadable = {
  reason: "builder_off",
  message: "the builder is off, so the built page cannot be read",
};
/** How many built pages, as converted at one version, are kept to compare mockup pages with. */
const CONVERTED_CACHE_SIZE = 256;

type StructureRead =
  | { ok: true; structure: PageStructure }
  | { ok: false; unreadable: BuiltPageUnreadable };

/** The full id of a built page, which a page that extends it names: its category's, then its own. */
export function fullIdOf(page: PageSummary): string {
  return page.category ? `${page.category}.${page.id}` : page.id;
}

/** Each built page as converted for a mockup page, by mockup, page, ref and version: the same source converts the same. */
const converted = new Map<string, Promise<MockupSpecPage>>();

/** Reads of the builder, each made once however many pages ask for it. */
export class BuilderReads {
  private pageList: Promise<readonly PageSummary[]> | undefined;
  private readonly structures = new Map<string, Promise<StructureRead>>();

  /** `mockupsDir` names the project whose named compositions a conversion reads. */
  constructor(
    private readonly reader: PageReader,
    private readonly mockupsDir?: string,
  ) {}

  /** The project's pages, or none when the builder cannot list them. */
  pages(): Promise<readonly PageSummary[]> {
    this.pageList ??= this.reader.listPages().catch((error: unknown) => {
      Logging.Warn("[DMS] mockup: the project's pages cannot be read", error);
      return [];
    });
    return this.pageList;
  }

  /** The ref of the built page whose full id is `fullId`, or undefined when the project has none. */
  async refOf(fullId: string): Promise<string | undefined> {
    return (await this.pages()).find((page) => fullIdOf(page) === fullId)?.ref;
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
  convert(
    name: MockupName,
    pageId: string,
    structure: PageStructure,
  ): Promise<MockupSpecPage> {
    const key = [name, pageId, structure.page.ref, structure.version].join(
      "\n",
    );
    let page = converted.get(key);
    if (!page) {
      page = this.converting(name, pageId, structure);
      converted.set(key, page);
      page.catch(() => converted.delete(key));
      if (converted.size > CONVERTED_CACHE_SIZE) {
        const [oldest] = converted.keys();
        if (oldest !== undefined) converted.delete(oldest);
      }
    }
    return page;
  }

  private async converting(
    name: MockupName,
    pageId: string,
    structure: PageStructure,
  ): Promise<MockupSpecPage> {
    const definitions =
      this.mockupsDir === undefined
        ? undefined
        : await projectDefinitions(this.mockupsDir);
    return convertPage(structure, pageId, {
      oracle: openOracle(name, pageId, definitions),
      resources: await readResources(
        collectControllers(structure.blocks),
        this.reader,
      ),
    }).page;
  }
}

/** A node of a page, where it is in the spec and by the ids of it and its parents. */
interface PlacedNode {
  node: MockupNode;
  pointer: string;
  /** Its id and its parents', `/`-joined; undefined when it or a parent has none. */
  key: string | undefined;
  children: PlacedNode[];
}

/** `nodes`, at `pointer` in the spec, each with its children placed. */
function nodesOf(
  nodes: readonly MockupNode[],
  pointer: string,
  parentKey: string | undefined = "",
): PlacedNode[] {
  return nodes.map((node, index) => {
    const at = `${pointer}/${index}`;
    const key =
      parentKey === undefined || node.id === undefined
        ? undefined
        : parentKey === ""
          ? node.id
          : `${parentKey}/${node.id}`;
    return {
      node,
      pointer: at,
      key,
      children: nodesOf(node.children ?? [], `${at}/children`, key),
    };
  });
}

/** What a node draws of itself, its children aside. */
function ownContent({
  type,
  componentName,
  options,
  slot,
  colSpan,
}: MockupNode) {
  return { type, componentName, options, slot, colSpan };
}

function localBlockOf({
  node,
  pointer,
}: Pick<PlacedNode, "node" | "pointer">): MockupLocalBlock {
  const type = node.type ?? node.componentName;
  return {
    pointer,
    ...(type !== undefined && { type }),
    ...(node.id !== undefined && { id: node.id }),
  };
}

/** Every node of `nodes` and under them, keyed by its ids. */
function byKey(nodes: readonly MockupNode[]): Map<string, MockupNode> {
  const keyed = new Map<string, MockupNode>();
  const visit = (placed: readonly PlacedNode[]) => {
    for (const entry of placed) {
      if (entry.key !== undefined) keyed.set(entry.key, entry.node);
      visit(entry.children);
    }
  };
  visit(nodesOf(nodes, ""));
  return keyed;
}

/** How the nodes of a mockup page differ from those of its built page. */
interface TreeDiff {
  /** The nodes the built page has none of, by their ids: added in the mockup. */
  added: PlacedNode[];
  /** The nodes the built page holds with other content. */
  changed: PlacedNode[];
  /** Whether a node of the built page is gone from the mockup page. */
  removed: boolean;
}

/** How `tree`, at `pointer`, differs from `built`. A node added or changed is listed alone, its children with it. */
function diffTree(
  tree: readonly MockupNode[],
  pointer: string,
  built: readonly MockupNode[],
): TreeDiff {
  const builtNodes = byKey(built);
  const diff: TreeDiff = { added: [], changed: [], removed: false };
  const seen = new Set<string>();
  const visit = (entries: readonly PlacedNode[]) => {
    for (const entry of entries) {
      const match =
        entry.key === undefined ? undefined : builtNodes.get(entry.key);
      if (entry.key !== undefined) seen.add(entry.key);
      if (!match) {
        diff.added.push(entry);
        continue;
      }
      if (!isDeepStrictEqual(ownContent(entry.node), ownContent(match))) {
        diff.changed.push(entry);
      }
      visit(entry.children);
    }
  };
  visit(nodesOf(tree, pointer));
  diff.removed = [...builtNodes.keys()].some((key) => !seen.has(key));
  return diff;
}

function byPointer(left: PlacedNode, right: PlacedNode): number {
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
  const { ref, version: recorded } = page.livePage;
  const unread = (unreadable: BuiltPageUnreadable): MockupBuiltLink => ({
    kind: "copy",
    ref,
    recorded,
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
  const diff = diffTree(page.tree, `/pages/${index}/tree`, built.tree);
  const metaChanged =
    page.title !== built.title ||
    page.icon !== built.icon ||
    page.description !== built.description;
  const local = (
    builtChanged ? diff.added : [...diff.added, ...diff.changed]
  ).sort(byPointer);
  return {
    kind: "copy",
    ref,
    recorded,
    current,
    builtChanged,
    editedLocally:
      local.length > 0 || (!builtChanged && (diff.removed || metaChanged)),
    localBlocks: local.map(localBlockOf),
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
      localBlockOf({ node, pointer: `/pages/${index}/tree/${at}` }),
    ),
  );
  const recorded = pages.find(({ page }) => page.sourceVersion !== undefined)
    ?.page.sourceVersion;
  const base = {
    kind: "extension" as const,
    ...(recorded !== undefined && { recorded }),
    editedLocally: localBlocks.length > 0,
    localBlocks,
  };
  if (!reads) {
    return { ...base, builtChanged: false, unreadable: BUILDER_OFF };
  }
  const ref = await reads.refOf(target);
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
  return {
    ...base,
    ref,
    current,
    builtChanged: recorded !== undefined && current !== recorded,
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
