import { Logging } from "@antelopejs/interface-core/logging";
import type {
  CategorySummary,
  PageSummary,
} from "@antelopejs/interface-dms-builder";
import { builtPageLinks, fullIdOf } from "./built-relation";
import { openOracle } from "./compile";
import { collectControllers, convertPage, recordedNow } from "./from-page";
import { freePageId, type LivePages, readResources } from "./live-page";
import { sectionCategory } from "./live-page-section";
import {
  type Json,
  type JsonObject,
  jsonObjectSchema,
  type MockupCategory,
  type MockupIssue,
  type MockupName,
  type MockupSpecPage,
  type MockupSpec,
  specSchema,
} from "./model";
import { menuOrder, placePage } from "./page-placement";
import { parseSpec } from "./parse-spec";
import { type CompileProject, compileSpecWithModules } from "./compile-modules";
import {
  projectCompile,
  readSpecSource,
  type SpecDigest,
  withSpecLock,
} from "./source";
import { BACKEND_PHRASES } from "./summary-phrases";

/** A JSON pointer into a page: its index, then the rest of the pointer. */
const PAGE_POINTER = /^\/pages\/(\d+)(\/.*)?$/u;

/** Whether the project itself holds the page, not one of its modules. */
function isOwned(page: PageSummary): boolean {
  return page.sourceModule === undefined;
}

/**
 * `spec` with each page the project owns that it neither copies (its
 * `livePage.ref`) nor extends (its `extends`, the page's full id) converted
 * from its built page, linked with `livePage` and drawn as built, at its real
 * place: under the category of its sidebar section, among the pages it holds
 * converted from the app in the sidebar's order, last in that section
 * otherwise (see {@link placePage}). Everything else in `spec` is kept as
 * written. `spec` itself is answered when nothing is added: it holds every
 * built page already, the builder is off, no structure reads, or the
 * assembled spec has an issue `spec` does not have, such as one in an added
 * page. A page whose structure cannot be read is skipped. `name` stands in
 * issue messages only, and `project` holds the named compositions the built
 * pages use.
 */
export async function withBuiltPages(
  spec: JsonObject,
  name: MockupName,
  pages: LivePages,
  project: CompileProject = {},
): Promise<JsonObject> {
  const read = specSchema.safeParse(spec);
  if (!read.success) return spec;
  try {
    const added = await addMissingPages(read.data, name, pages, project);
    if (!added) return spec;
    const text = JSON.stringify(asWritten(spec, read.data, added));
    const issues = await newIssues(name, text, project, {
      spec,
      parsed: read.data,
      placed: added,
    });
    if (!issues.length) return jsonObjectSchema.parse(JSON.parse(text));
    Logging.Warn(
      `[DMS] mockup "${name}": the project's pages are not drawn, the converted spec has issues`,
      issues.map(({ path, message }) => `${path}: ${message}`),
    );
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": the project's pages cannot be listed`,
      error,
    );
  }
  return spec;
}

/** The issues of the spec at `text`. */
async function issuesOf(
  name: MockupName,
  text: string,
  project: CompileProject,
): Promise<readonly MockupIssue[]> {
  const read = parseSpec(text);
  return read.ok
    ? (
        await compileSpecWithModules(
          name,
          read.spec,
          undefined,
          undefined,
          project,
        )
      ).issues
    : read.issues;
}

/** The pointer `path` into `placed` as it points into `parsed`, or undefined for a page `placed` adds. */
function pathIn(
  path: string,
  parsed: MockupSpec,
  placed: MockupSpec,
): string | undefined {
  const match = PAGE_POINTER.exec(path);
  if (!match) return path;
  const page = placed.pages[Number(match[1])];
  const index = page ? parsed.pages.indexOf(page) : -1;
  return index === -1 ? undefined : `/pages/${index}${match[2] ?? ""}`;
}

/**
 * The issues of the spec at `text`, `spec` with the pages `placed` adds to
 * `parsed`, its parse, that `spec` does not have: each issue of an added
 * page, and each other one `spec` lacks at the same place.
 */
async function newIssues(
  name: MockupName,
  text: string,
  project: CompileProject,
  {
    spec,
    parsed,
    placed,
  }: { spec: JsonObject; parsed: MockupSpec; placed: MockupSpec },
): Promise<readonly MockupIssue[]> {
  const issues = await issuesOf(name, text, project);
  if (!issues.length) return issues;
  const known = new Set(
    (await issuesOf(name, JSON.stringify(spec), project)).map(
      ({ path, message }) => `${path}\n${message}`,
    ),
  );
  return issues.filter(({ path, message }) => {
    const before = pathIn(path, parsed, placed);
    return before === undefined || !known.has(`${before}\n${message}`);
  });
}

/**
 * `blank` with its pages replaced by each page the project owns, converted as
 * {@link withBuiltPages} converts them; `blank` itself when none converts.
 */
export async function seedOwnedPages(
  blank: JsonObject,
  name: MockupName,
  pages: LivePages,
  project: CompileProject = {},
): Promise<JsonObject> {
  const seeded = await withBuiltPages(
    { ...blank, pages: [] },
    name,
    pages,
    project,
  );
  return Array.isArray(seeded.pages) && seeded.pages.length > 0
    ? seeded
    : blank;
}

/**
 * Adds to the spec of mockup `name` the built pages it lacks, as
 * {@link withBuiltPages} does, and writes it when that adds any; nothing
 * without `pages`. The spec is read and written inside {@link withSpecLock},
 * so no write lands between. `onWritten` receives the digest of the file it
 * wrote, inside that lock.
 */
export async function addBuiltPages(
  mockupsDir: string,
  name: MockupName,
  pages: LivePages | undefined,
  onWritten?: (digest: SpecDigest) => void,
): Promise<void> {
  if (!pages) return;
  await withSpecLock(mockupsDir, name, async (write) => {
    const current = (await readSpecSource(mockupsDir, name))?.spec;
    if (!current) return;
    const project = await projectCompile(mockupsDir);
    const next = await withBuiltPages(current, name, pages, project);
    if (next !== current) {
      const written = await write(next, {
        by: "disk",
        ...BACKEND_PHRASES.builtPagesAdded(),
      });
      if (written.ok) onWritten?.(written.digest);
    }
  });
}

/** The values of `spec` as written, in the order `parsed` lists them, a value `parsed` has not as JSON. */
function writtenIn<Item extends object>(
  written: Json | undefined,
  parsed: readonly Item[],
  placed: readonly Item[],
): Json[] {
  const raw = Array.isArray(written) ? written : [];
  const byItem = new Map<object, Json | undefined>(
    parsed.map((item, index) => [item, raw[index]]),
  );
  return placed.map(
    (item) =>
      byItem.get(item) ??
      jsonObjectSchema.parse(JSON.parse(JSON.stringify(item))),
  );
}

/** `spec` as written, with the pages and categories `placed` adds to `parsed`, its parse, each where `placed` puts it. */
function asWritten(
  spec: JsonObject,
  parsed: MockupSpec,
  placed: MockupSpec,
): JsonObject {
  return {
    ...spec,
    ...(placed.categories && {
      categories: writtenIn(
        spec.categories,
        parsed.categories ?? [],
        placed.categories,
      ),
    }),
    pages: writtenIn(spec.pages, parsed.pages, placed.pages),
  };
}

/** What the built pages are read from: the builder, its sections and the project's files. */
interface SeedSource {
  categories: readonly CategorySummary[];
  pages: LivePages;
  project: CompileProject;
}

/** The page `ref` drawn as built, with its sidebar section; undefined, and logged, when it cannot be read. */
async function drawn(
  ref: string,
  name: MockupName,
  seeded: MockupSpec,
  { categories, pages, project }: SeedSource,
): Promise<{ page: MockupSpecPage; category?: MockupCategory } | undefined> {
  try {
    const read = await pages.pageStructure(ref);
    if (!read.ok) {
      Logging.Warn(
        `[DMS] mockup "${name}": the page ${ref} is not drawn: ${read.error.code}`,
      );
      return undefined;
    }
    const id = freePageId(seeded, ref);
    const { page } = recordedNow(
      convertPage(read.data, id, {
        oracle: openOracle(name, id, project.definitions),
        resources: await readResources(
          collectControllers(read.data.blocks),
          pages,
        ),
      }),
    );
    return { page, category: sectionCategory(read.data, categories) };
  } catch (error) {
    Logging.Warn(`[DMS] mockup "${name}": the page ${ref} is not drawn`, error);
    return undefined;
  }
}

/** `spec` with the owned built pages it neither copies nor extends placed in it, or undefined when none is added. */
async function addMissingPages(
  spec: MockupSpec,
  name: MockupName,
  pages: LivePages,
  project: CompileProject,
): Promise<MockupSpec | undefined> {
  const [listed, categories] = await Promise.all([
    pages.listPages(),
    pages.listCategories(),
  ]);
  const links = [...builtPageLinks(spec).values()];
  const copied = new Set(
    links.flatMap((link) => (link.kind === "copy" ? [link.ref] : [])),
  );
  const extended = new Set(
    links.flatMap((link) => (link.kind === "extension" ? [link.target] : [])),
  );
  const missing = new Set(
    listed
      .filter(
        (page) =>
          isOwned(page) &&
          !copied.has(page.ref) &&
          !extended.has(fullIdOf(page)),
      )
      .map(({ ref }) => ref),
  );
  if (missing.size === 0) return undefined;
  const order = menuOrder(listed, categories);
  let seeded = spec;
  for (const ref of order.filter((candidate) => missing.has(candidate))) {
    const converted = await drawn(ref, name, seeded, {
      categories,
      pages,
      project,
    });
    if (converted) {
      seeded = placePage(seeded, converted.page, converted.category, order);
    }
  }
  return seeded === spec ? undefined : seeded;
}
