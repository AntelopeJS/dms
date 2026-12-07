import { Logging } from "@antelopejs/interface-core/logging";
import type {
  CategorySummary,
  PageSummary,
} from "@antelopejs/interface-dms-builder";
import { openOracle } from "./compile";
import { collectControllers, convertPage } from "./from-page";
import { freePageId, type LivePages, readResources } from "./live-page";
import { sectionCategory } from "./live-page-section";
import {
  type JsonObject,
  jsonObjectSchema,
  type MockupCategory,
  type MockupName,
  type MockupSpecPage,
  type MockupSpec,
  specSchema,
} from "./model";
import { menuOrder, placePage } from "./page-placement";
import { parseSpec } from "./parse-spec";
import { compileSpecWithModules } from "./compile-modules";

/** Whether the project itself holds the page, not one of its modules. */
function isOwned(page: PageSummary): boolean {
  return page.sourceModule === undefined;
}

/**
 * `blank` with each page the project owns converted from its built page, in
 * the sidebar's order and sections, each linked with `livePage` and drawn as
 * built. The template's pages are replaced by them; `blank` itself is
 * answered when nothing converts: the builder is off, the project owns no
 * page, no structure reads, or the assembled spec has issues. A page whose
 * structure cannot be read is skipped. `name` stands in issue messages only.
 */
export async function seedOwnedPages(
  blank: JsonObject,
  name: MockupName,
  pages: LivePages,
): Promise<JsonObject> {
  const template = specSchema.safeParse(blank);
  if (!template.success) return blank;
  try {
    const seeded = await convertOwnedPages(template.data, name, pages);
    if (!seeded) return blank;
    const text = JSON.stringify(seeded);
    const read = parseSpec(text);
    const { issues } = read.ok
      ? await compileSpecWithModules(name, read.spec)
      : { issues: read.issues };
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
  return blank;
}

/** The page `ref` drawn as built, with its sidebar section; undefined, and logged, when it cannot be read. */
async function drawn(
  ref: string,
  name: MockupName,
  seeded: MockupSpec,
  categories: readonly CategorySummary[],
  pages: LivePages,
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
    const { page } = convertPage(read.data, id, {
      oracle: openOracle(name, id),
      resources: await readResources(
        collectControllers(read.data.blocks),
        pages,
      ),
    });
    return { page, category: sectionCategory(read.data, categories) };
  } catch (error) {
    Logging.Warn(`[DMS] mockup "${name}": the page ${ref} is not drawn`, error);
    return undefined;
  }
}

/** `template` over the converted pages, or undefined when none converted. */
async function convertOwnedPages(
  template: MockupSpec,
  name: MockupName,
  pages: LivePages,
): Promise<MockupSpec | undefined> {
  const [listed, categories] = await Promise.all([
    pages.listPages(),
    pages.listCategories(),
  ]);
  const owned = new Set(listed.filter(isOwned).map(({ ref }) => ref));
  const order = menuOrder(listed, categories);
  let seeded: MockupSpec = { ...template, pages: [] };
  for (const ref of order.filter((candidate) => owned.has(candidate))) {
    const converted = await drawn(ref, name, seeded, categories, pages);
    if (converted) {
      seeded = placePage(seeded, converted.page, converted.category, order);
    }
  }
  return seeded.pages.length ? seeded : undefined;
}
