import type { MockupCategory, MockupModule, MockupPageState } from "./mockup";
import {
  layoutSections,
  type OverviewLayout,
  type OverviewPage,
} from "./mockupOverview";
import {
  layoutDomains,
  mockupObjects,
  type MockupExits,
} from "./mockupOverviewDomains";
import {
  overviewSections,
  type OverviewSectionTitle,
} from "./mockupOverviewSections";
import { pageForest } from "./mockupPageTree";

/**
 * How the Overview groups the pages: `category`, a section of the sidebar in
 * rows of its own; or `domain`, a section as a zone, in it each object as one
 * column of pages.
 */
export const OVERVIEW_GROUPINGS = ["category", "domain"] as const;

export type OverviewGrouping = (typeof OVERVIEW_GROUPINGS)[number];

/** What the Overview lays out. */
export interface OverviewContent {
  /** In the sidebar's order. */
  pages: readonly MockupPageState[];
  categories: readonly MockupCategory[];
  modules: readonly MockupModule[];
  exits: MockupExits;
  /** The height a page is drawn at, once it is known. */
  heightOf: (page: string) => number | undefined;
}

/** Each page the menu shows on top, with the pages laid out after it. */
function pageGroups(
  grouping: OverviewGrouping,
  { pages, exits }: OverviewContent,
): MockupPageState[][] {
  if (grouping === "domain") return mockupObjects(pages, exits);
  const forest = pageForest(pages, {
    idOf: (page) => page.id,
    parentOf: (page) => page.parent,
  });
  return forest.roots.map((root) => [
    root,
    ...forest.descendants(root.id).map((child) => child.page),
  ]);
}

/**
 * Where every page of the mockup sits on the Overview, and the label of each
 * section. A mockup with neither sections, modules nor Settings has no label
 * by category; by domain it is one zone.
 */
export function layoutOverview(
  grouping: OverviewGrouping,
  content: OverviewContent,
): OverviewLayout<OverviewSectionTitle> {
  const { categories, modules, heightOf } = content;
  const groups = new Map<string, OverviewPage[]>();
  const roots: MockupPageState[] = [];
  for (const group of pageGroups(grouping, content)) {
    const [root] = group;
    if (!root) continue;
    roots.push(root);
    groups.set(
      root.id,
      group.map(({ id }) => ({ id, height: heightOf(id) })),
    );
  }
  const sections = overviewSections(categories, modules, roots).map(
    ({ title, pages }) => ({
      title,
      groups: pages.flatMap((page) => [groups.get(page.id) ?? []]),
    }),
  );
  if (grouping === "domain") {
    return layoutDomains(
      sections.map(({ title, groups: objects }) => ({ label: title, objects })),
    );
  }
  const isSectioned =
    categories.length > 0 ||
    sections.some(({ title }) => title.module || title.isSettings);
  return layoutSections(
    sections.map(({ title, groups: trees }) => ({
      ...(isSectioned && { label: title }),
      pages: trees.flat(),
    })),
  );
}
