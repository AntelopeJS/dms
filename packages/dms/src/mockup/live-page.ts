import { resolve } from "node:path";
import {
  type CategorySummary,
  GetPageStructure,
  GetResourceStructure,
  ListCategories,
  ListPages,
  type OpResult,
  type PageStructure,
  type PageSummary,
  type ResourceStructure,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { openOracle } from "./compile";
import {
  collectControllers,
  convertPage,
  type SketchNote,
  slugOf,
} from "./from-page";
import type {
  JsonObject,
  MockupCategory,
  MockupIssue,
  MockupName,
  MockupSpec,
  MockupSpecPage,
} from "./model";
import {
  jsonObjectSchema,
  pageIdSchema,
  parseMockupName,
  specSchema,
} from "./model";
import { menuOrder, placePage, withCategory } from "./page-placement";
import { queued } from "./queue";
import {
  readSpecSource,
  type SpecDigest,
  type SpecWriteResult,
  withSpecLock,
} from "./source";

export interface LivePages {
  listPages(): Promise<readonly PageSummary[]>;
  listCategories(): Promise<readonly CategorySummary[]>;
  pageStructure(ref: string): Promise<OpResult<PageStructure>>;
  resourceStructure(ref: string): Promise<OpResult<ResourceStructure>>;
}

/** The project's pages, as the builder reads them. */
export const BUILDER_PAGES: LivePages = {
  listPages: () => ListPages(),
  listCategories: () => ListCategories(),
  pageStructure: (ref) => GetPageStructure(ref),
  resourceStructure: (ref) => GetResourceStructure(ref),
};

export type LivePageTarget = { pageRef: string } | { path: string };

export interface EditAsMockupOptions {
  /** Convert again over the page's existing mockup instead of opening it. */
  replace?: boolean;
  /** Refuses a replace when the mockup's `spec.json` changed since this digest was read. */
  digest?: SpecDigest;
  /** Reaches the page of this mockup converted from the live page, never another mockup. */
  mockup?: MockupName;
  /**
   * Converts the page into this existing mockup, at its real place, instead
   * of the page's own mockup; refused when the mockup already holds it,
   * unless `replace`.
   */
  into?: MockupName;
  /**
   * The issues that refuse writing `next` over the `current` spec of a mockup,
   * asked inside its spec lock: a block another viewer holds, which a
   * conversion would change. A write with issues answers `conflict`.
   */
  refusals?: (
    mockup: MockupName,
    current: JsonObject,
    next: JsonObject,
  ) => MockupIssue[];
}

type Opened = { mockup: MockupName; page: string; url: string };

export type EditAsMockupAnswer =
  | ({
      ok: true;
      /** `added` when the page joined an existing mockup (`into`). */
      outcome: "created" | "replaced" | "added";
      sketches: SketchNote[];
      /** The fixture keys Real data reads from a live route. */
      liveRoutes: string[];
    } & Opened)
  | ({
      ok: true;
      outcome: "reopened";
      /** Whether the live page changed since it was converted. */
      stale: boolean;
      /** The digest of `spec.json` now: a replace must send it back. */
      digest: SpecDigest;
    } & Opened)
  | {
      ok: false;
      error: "not_found" | "unreadable" | "conflict" | "invalid";
      message: string;
      /** The issues that refused the converted spec, each at its JSON pointer. */
      errors: Pick<MockupIssue, "path" | "message">[];
    };

type Failure = Extract<EditAsMockupAnswer, { ok: false }>;

type LinkedSlot = {
  kind: "linked";
  name: MockupName;
  /** The id and version the page records, read from `spec.json` as written. */
  page: { id: string; version: string };
  /** Undefined when `spec.json` no longer passes the schema. */
  spec: MockupSpec | undefined;
  /** The page's place in `pages`, in the file and in `spec` alike. */
  index: number;
  digest: SpecDigest;
};

type Slot = { kind: "free"; name: MockupName } | LinkedSlot;

const MAX_SUFFIX = 99;

const specPagesSchema = z.object({ pages: z.array(z.unknown()) });
const linkedPageSchema = z.object({
  id: z.string(),
  livePage: z.object({ ref: z.string(), version: z.string() }),
});

function failure(
  error: Failure["error"],
  message: string,
  errors: Failure["errors"] = [],
): Failure {
  return {
    ok: false,
    error,
    message,
    errors: errors.map(({ path, message: sentence }) => ({
      path,
      message: sentence,
    })),
  };
}

function trimmedPath(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}

function answers(ref: string, segments: readonly string[]): boolean {
  const pattern = trimmedPath(ref).split("/");
  return (
    pattern.length === segments.length &&
    pattern.every(
      (part, index) =>
        part === segments[index] ||
        (part.startsWith(":") && segments[index] !== ""),
    )
  );
}

/**
 * The ref of the page a dashboard path shows: the page whose ref is the
 * path, else the first whose `:param` segments match it.
 */
export function resolvePageRef(
  path: string,
  pages: readonly Pick<PageSummary, "ref">[],
): string | undefined {
  const wanted = trimmedPath(path);
  const exact = pages.find((page) => trimmedPath(page.ref) === wanted);
  if (exact) return exact.ref;
  const segments = wanted.split("/");
  return pages.find(
    (page) => page.ref.includes(":") && answers(page.ref, segments),
  )?.ref;
}

function mockupUrl(name: MockupName, page: string): string {
  const query = new URLSearchParams({ name, page });
  return `/mockup?${query.toString()}`;
}

/**
 * The page of `spec` converted from `ref`, read loosely: a hand edit that
 * breaks the schema elsewhere in the file does not unlink it.
 */
function linkedPageOf(
  spec: JsonObject | undefined,
  ref: string,
): { index: number; id: string; version: string } | undefined {
  const read = specPagesSchema.safeParse(spec);
  if (!read.success) return undefined;
  for (const [index, entry] of read.data.pages.entries()) {
    const page = linkedPageSchema.safeParse(entry);
    if (page.success && page.data.livePage.ref === ref) {
      return { index, id: page.data.id, version: page.data.livePage.version };
    }
  }
  return undefined;
}

/**
 * The mockup of `ref`: under its slug, or the first `-2`, `-3`... that is
 * free or already holds a page converted from `ref`, valid or not. A mockup
 * made by hand, or from another page, is never taken.
 */
async function slotFor(mockupsDir: string, ref: string): Promise<Slot> {
  const base = slugOf(ref);
  for (let suffix = 1; suffix <= MAX_SUFFIX; suffix += 1) {
    const name = parseMockupName(suffix === 1 ? base : `${base}-${suffix}`);
    if (!name) continue;
    const slot = await linkedSlot(mockupsDir, name, ref);
    if (slot) return slot;
  }
  throw new Error(`no mockup name is left for the page ${ref}`);
}

/** Mockup `name`: free when it does not exist, linked when a page of it was converted from `ref`. */
async function linkedSlot(
  mockupsDir: string,
  name: MockupName,
  ref: string,
): Promise<Slot | undefined> {
  const source = await readSpecSource(mockupsDir, name);
  if (!source) return { kind: "free", name };
  const linked = linkedPageOf(source.spec, ref);
  if (!linked) return undefined;
  const spec = specSchema.safeParse(source.spec);
  return {
    kind: "linked",
    name,
    page: { id: linked.id, version: linked.version },
    spec: spec.success ? spec.data : undefined,
    index: linked.index,
    digest: source.digest,
  };
}

/** The slot a conversion writes: the page of `options.mockup` linked to `ref`, else the page's own mockup. */
async function targetSlot(
  mockupsDir: string,
  ref: string,
  mockup: MockupName | undefined,
): Promise<Slot | Failure> {
  if (mockup === undefined) return slotFor(mockupsDir, ref);
  const slot = await linkedSlot(mockupsDir, mockup, ref);
  return slot?.kind === "linked"
    ? slot
    : failure("not_found", `the mockup ${mockup} has no page linked to ${ref}`);
}

/** The structure of each resource of `refs` the builder reads, by ref. */
export async function readResources(
  refs: readonly string[],
  pages: LivePages,
): Promise<Map<string, ResourceStructure>> {
  const reads = await Promise.all(
    refs.map(async (ref) => [ref, await pages.resourceStructure(ref)] as const),
  );
  return new Map(
    reads.flatMap(([ref, read]) => (read.ok ? [[ref, read.data]] : [])),
  );
}

/** The spec a replace converts over, and the place of the page in it. */
type Replaced = { spec: MockupSpec; index: number };

/** Whether a replace may write over the linked mockup, or why it may not. */
function replaceable(
  slot: LinkedSlot,
  digest: SpecDigest | undefined,
): Replaced | Failure {
  if (!slot.spec) {
    return failure(
      "invalid",
      "spec.json has issues: fix them before converting the page again",
    );
  }
  if (digest !== undefined && digest !== slot.digest) {
    return failure("conflict", "spec.json changed since it was read");
  }
  return { spec: slot.spec, index: slot.index };
}

function specWith(
  replaced: Replaced | undefined,
  structure: PageStructure,
  page: MockupSpecPage,
): MockupSpec {
  if (!replaced) {
    return { version: 1, title: structure.page.displayName, pages: [page] };
  }
  const pages = replaced.spec.pages.map((existing, index) =>
    index === replaced.index ? page : existing,
  );
  return pages.length === 1
    ? { ...replaced.spec, title: page.title, pages }
    : { ...replaced.spec, pages };
}

/** The built-in section the mockup's default section stands for, in the app and in each module. */
const DEFAULT_SECTION_ID = "pages";
const FALLBACK_CATEGORY_ID = "section";

/** A category id as a mockup spec takes it, from a builder category id. */
function categoryIdOf(id: string): string {
  const slug = id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 64);
  return pageIdSchema.safeParse(slug).success ? slug : FALLBACK_CATEGORY_ID;
}

/**
 * The mockup category of the live page's sidebar section, none for the
 * default Pages section, which a mockup draws for a page without category.
 */
export function sectionCategory(
  structure: PageStructure,
  categories: readonly CategorySummary[],
): MockupCategory | undefined {
  const ref = structure.page.section;
  if (ref === undefined) return undefined;
  const section = categories.find((category) => category.ref === ref);
  const id = ref.split(".").at(-1) ?? ref;
  if (!section || id === DEFAULT_SECTION_ID) return undefined;
  const category: MockupCategory = {
    id: categoryIdOf(id),
    title: section.displayName,
  };
  if (section.icon !== undefined) category.icon = section.icon;
  if (section.placement !== undefined) category.placement = section.placement;
  return category;
}

/** `spec` with `page` filed under `category`, which joins the spec's categories unless one has its id or title. */
function inCategory(
  spec: MockupSpec,
  pageId: string,
  category: MockupCategory | undefined,
): MockupSpec {
  if (!category) return spec;
  const filed = withCategory(spec, category);
  return {
    ...spec,
    categories: filed.categories,
    pages: spec.pages.map((page) =>
      page.id === pageId ? { ...page, category: filed.id } : page,
    ),
  };
}

async function readStructure(
  target: LivePageTarget,
  pages: LivePages,
): Promise<PageStructure | Failure> {
  const ref =
    "pageRef" in target
      ? target.pageRef
      : resolvePageRef(target.path, await pages.listPages());
  if (ref === undefined) {
    return failure(
      "not_found",
      `no page of the project answers ${"path" in target ? target.path : ""}`,
    );
  }
  const read = await pages.pageStructure(ref);
  if (read.ok) return read.data;
  return read.error.code === "not_found"
    ? failure("not_found", `the builder has no page ${ref}`)
    : failure(
        "unreadable",
        `the builder cannot read the page ${ref}: ${read.error.code}`,
      );
}

/**
 * Converts a live page into a mockup page and writes it, or opens the mockup
 * it already has. The same page always reaches the same mockup: a second
 * call writes nothing and says whether the page changed since, unless it
 * asks to `replace` it, which converts again over that page alone. Calls on
 * one mockups directory run one after the other, and after any apply to a
 * live page queued before them, so two pages whose names slug alike never
 * pick the same free name.
 */
export function editPageAsMockup(
  mockupsDir: string,
  target: LivePageTarget,
  options: EditAsMockupOptions = {},
  pages: LivePages = BUILDER_PAGES,
): Promise<EditAsMockupAnswer> {
  return queued(resolve(mockupsDir), () =>
    convertLivePage(mockupsDir, target, options, pages),
  );
}

async function convertLivePage(
  mockupsDir: string,
  target: LivePageTarget,
  options: EditAsMockupOptions,
  pages: LivePages,
): Promise<EditAsMockupAnswer> {
  const structure = await readStructure(target, pages);
  if ("ok" in structure) return structure;
  if (options.into !== undefined) {
    return convertInto(mockupsDir, options.into, structure, options, pages);
  }
  const slot = await targetSlot(mockupsDir, structure.page.ref, options.mockup);
  if ("ok" in slot) return slot;
  const pageId = slot.kind === "linked" ? slot.page.id : slot.name;
  const opened = {
    mockup: slot.name,
    page: pageId,
    url: mockupUrl(slot.name, pageId),
  };
  if (slot.kind === "linked" && !options.replace) {
    return {
      ok: true,
      outcome: "reopened",
      stale: slot.page.version !== structure.version,
      digest: slot.digest,
      ...opened,
    };
  }
  const replaced =
    slot.kind === "linked" ? replaceable(slot, options.digest) : undefined;
  if (replaced && "ok" in replaced) return replaced;
  const resources = await readResources(
    collectControllers(structure.blocks),
    pages,
  );
  const converted = convertPage(structure, pageId, {
    oracle: openOracle(slot.name, pageId),
    resources,
  });
  const spec = inCategory(
    specWith(replaced, structure, converted.page),
    pageId,
    sectionCategory(structure, await pages.listCategories()),
  );
  const read = slot.kind === "linked" ? slot.digest : undefined;
  const written = await writeConverted(
    mockupsDir,
    slot.name,
    read,
    spec,
    options,
  );
  if (!written) {
    return failure("conflict", "spec.json changed since it was read");
  }
  if ("error" in written) return written;
  if (!written.ok) {
    return failure("invalid", "the converted spec has issues", written.errors);
  }
  return {
    ok: true,
    outcome: slot.kind === "linked" ? "replaced" : "created",
    sketches: converted.sketches,
    liveRoutes: Object.keys(converted.page.liveRoutes ?? {}),
    ...opened,
  };
}

/**
 * Writes the converted spec `next` over `mockup` under its spec lock, as the
 * spec read at `digest`. Undefined when the file changed since, and a failure
 * when `options.refusals` holds a block of the file that `next` changes.
 */
async function writeConverted(
  mockupsDir: string,
  mockup: MockupName,
  digest: SpecDigest | undefined,
  next: MockupSpec,
  options: EditAsMockupOptions,
): Promise<SpecWriteResult | Failure | undefined> {
  return withSpecLock(mockupsDir, mockup, async (write) => {
    const current = await readSpecSource(mockupsDir, mockup);
    if (current?.digest !== digest) return undefined;
    const errors =
      current?.spec && options.refusals
        ? options.refusals(
            mockup,
            current.spec,
            jsonObjectSchema.parse(JSON.parse(JSON.stringify(next))),
          )
        : [];
    return errors.length
      ? failure(
          "conflict",
          "another viewer is editing a block this conversion changes",
          errors,
        )
      : write(next, { by: "you" });
  });
}

/** A page id for `ref` that no page of `spec` has: its slug, suffixed when taken. */
export function freePageId(spec: MockupSpec, ref: string): string {
  const taken = new Set(spec.pages.map((page) => page.id));
  const base = slugOf(ref);
  let id = base;
  for (let suffix = 2; taken.has(id); suffix += 1) id = `${base}-${suffix}`;
  return id;
}

/**
 * Converts the live page into the existing mockup `into`: a new page at its
 * real place (see {@link placePage}), or, with `replace`, over the page of
 * `into` already converted from it, which keeps its id and its place. A
 * mockup that already holds the page is otherwise left as it is.
 */
async function convertInto(
  mockupsDir: string,
  into: MockupName,
  structure: PageStructure,
  options: EditAsMockupOptions,
  pages: LivePages,
): Promise<EditAsMockupAnswer> {
  const ref = structure.page.ref;
  const source = await readSpecSource(mockupsDir, into);
  if (!source) {
    return failure(
      "not_found",
      `the mockup ${into} does not exist: name an existing mockup, or leave into out to make the page's own`,
    );
  }
  const linked = linkedPageOf(source.spec, ref);
  if (linked && !options.replace) {
    return failure(
      "conflict",
      `the mockup ${into} already holds the page ${ref} as ${linked.id}: pass replace: true to convert it again over that page`,
    );
  }
  const read = specSchema.safeParse(source.spec);
  if (!read.success) {
    return failure(
      "invalid",
      `spec.json of the mockup ${into} has issues: fix them before converting a page into it`,
    );
  }
  if (options.digest !== undefined && options.digest !== source.digest) {
    return failure("conflict", "spec.json changed since it was read");
  }
  const spec = read.data;
  const pageId = linked?.id ?? freePageId(spec, ref);
  const converted = convertPage(structure, pageId, {
    oracle: openOracle(into, pageId),
    resources: await readResources(collectControllers(structure.blocks), pages),
  });
  const categories = await pages.listCategories();
  const category = sectionCategory(structure, categories);
  const next = linked
    ? inCategory(
        {
          ...spec,
          pages: spec.pages.map((page, index) =>
            index === linked.index ? converted.page : page,
          ),
        },
        pageId,
        category,
      )
    : placePage(
        spec,
        converted.page,
        category,
        menuOrder(await pages.listPages(), categories),
      );
  const written = await writeConverted(
    mockupsDir,
    into,
    source.digest,
    next,
    options,
  );
  if (!written) {
    return failure("conflict", "spec.json changed since it was read");
  }
  if ("error" in written) return written;
  if (!written.ok) {
    return failure("invalid", "the converted spec has issues", written.errors);
  }
  return {
    ok: true,
    outcome: linked ? "replaced" : "added",
    sketches: converted.sketches,
    liveRoutes: Object.keys(converted.page.liveRoutes ?? {}),
    mockup: into,
    page: pageId,
    url: mockupUrl(into, pageId),
  };
}
