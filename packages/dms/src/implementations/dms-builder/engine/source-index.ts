import type {
  CategorySummary,
  PageSummary,
} from "@antelopejs/interface-dms-builder";
import {
  type IndexedProject,
  indexedProject,
  invalidateIndexedProject,
} from "./indexed-project";
import { moduleOfFile } from "./modules";
import {
  type CategoryRecord,
  isTopLevelSection,
  type PageRecord,
  type ScanResult,
  scanProject,
} from "./scan";

let cached: { indexed: IndexedProject; scan: ScanResult } | undefined;

/**
 * The pages and categories of the app, as its files are right now.
 *
 * The scan is kept because parsing an app is not something to redo per lookup,
 * but it is dropped the moment a file it describes has been written by someone
 * other than the engine — an editor, a formatter, a `git checkout`. Holding on
 * to it through that would hand every reader a page that is no longer there,
 * and, worse, a `version` no write can ever match: a mutation re-reads the disk
 * before it checks, so a scan that does not would refuse every save as `stale`
 * against a file the builder itself was never shown.
 */
function getSourceIndex(): ScanResult {
  const indexed = indexedProject();
  if (cached?.indexed !== indexed) {
    cached = { indexed, scan: scanProject(indexed.project) };
  }
  return cached.scan;
}

export function invalidateSourceIndex(): void {
  cached = undefined;
  invalidateIndexedProject();
}

export function findPageRecord(ref: string): PageRecord | undefined {
  return getSourceIndex().pages.get(ref);
}

export function findCategoryRecord(ref: string): CategoryRecord | undefined {
  return getSourceIndex().categories.get(ref);
}

export function listPageRecords(): PageRecord[] {
  return Array.from(getSourceIndex().pages.values());
}

export function listCategoryRecords(): CategoryRecord[] {
  return Array.from(getSourceIndex().categories.values());
}

/**
 * The sidebar section a category shows under: itself when it is one, else its
 * nearest ancestor that is one. None for a category under no section, such
 * as one under Settings.
 */
export function sectionOf(categoryRef: string): CategoryRecord | undefined {
  const categories = getSourceIndex().categories;
  const seen = new Set<string>();
  let current = categories.get(categoryRef);
  while (current && !current.section && !seen.has(current.ref)) {
    seen.add(current.ref);
    current =
      current.parentRef === undefined
        ? undefined
        : categories.get(current.parentRef);
  }
  return current?.section ? current : undefined;
}

export function listPageSummaries(): PageSummary[] {
  return Array.from(getSourceIndex().pages.values()).map((page) => {
    const summary: PageSummary = {
      ref: page.ref,
      id: page.id,
      displayName: page.displayName,
      category: page.categoryRef,
      moduleId: page.moduleId,
      filepath: page.filepath,
      icon: page.icon,
      order: page.order,
      hidden: page.hidden,
      section: sectionOf(page.categoryRef)?.ref,
    };
    const source = moduleOfFile(page.filepath);
    if (source && !source.isProject) {
      summary.sourceModule = source.id;
    }
    return summary;
  });
}

export function listCategorySummaries(): CategorySummary[] {
  return Array.from(getSourceIndex().categories.values()).map((category) => ({
    ref: category.ref,
    displayName: category.displayName,
    parent: category.parentRef,
    icon: category.icon,
    order: category.order,
    section: category.section || undefined,
    placement: isTopLevelSection(category) ? category.placement : undefined,
  }));
}
