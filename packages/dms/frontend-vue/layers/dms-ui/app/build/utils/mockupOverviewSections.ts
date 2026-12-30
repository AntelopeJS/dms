import type { MockupCategory, MockupModule, MockupPageState } from "./mockup";
import {
  isAppPage,
  isSettingsPage,
  moduleOfPage,
} from "./mockupModuleNavigation";
import { layoutSections, type OverviewLayout } from "./mockupOverview";
import { pageForest } from "./mockupPageTree";
import { groupSections } from "./mockupSections";

/** The icon of a module the spec's pages name but its `modules` do not list. */
const UNLISTED_MODULE_ICON = "i-ph-squares-four";

/**
 * What labels a section's row of the Overview: a category of the app's menu,
 * none for the default section; a module, whose pages sit at `/modules/<id>`,
 * owner only; or Settings, where the spec's settings pages and the pages that
 * extend a Settings page sit.
 */
export interface OverviewSectionTitle {
  category?: MockupCategory;
  module?: Pick<MockupModule, "id" | "title" | "icon">;
  isSettings?: true;
}

/** The key of a row's label, unique among the Overview's rows: the category id, `module:<id>` or `~settings`, which no category id can be. */
export function overviewSectionKey(label: OverviewSectionTitle): string {
  if (label.module) return `module:${label.module.id}`;
  if (label.isSettings) return "~settings";
  return label.category?.id ?? "";
}

/** A row of the Overview: its label, and the top pages it lays out. */
export interface OverviewPageSection {
  title: OverviewSectionTitle;
  pages: MockupPageState[];
}

/**
 * The top pages of the mockup as the Overview rows them: the app's sections
 * first, the default one then each category, then each installed module with
 * the pages it adds or extends, then Settings with the spec's settings pages
 * and the pages that extend a Settings page. A module or Settings with no
 * page has no row.
 */
export function overviewSections(
  categories: readonly MockupCategory[],
  modules: readonly MockupModule[],
  roots: readonly MockupPageState[],
): OverviewPageSection[] {
  const app = groupSections(
    categories,
    roots.filter(isAppPage),
    (page) => page.category,
  ).map((section): OverviewPageSection => ({
    title: { category: section.category },
    pages: section.pages,
  }));
  const listed = new Set(modules.map((module) => module.id));
  const unlisted = [
    ...new Set(roots.map(moduleOfPage).filter((id) => id !== undefined)),
  ]
    .filter((id) => !listed.has(id))
    .map((id): Pick<MockupModule, "id" | "title" | "icon"> => ({
      id,
      title: id,
      icon: UNLISTED_MODULE_ICON,
    }));
  const ofModules = [...modules, ...unlisted].map(
    (module): OverviewPageSection => ({
      title: { module },
      pages: roots.filter((page) => moduleOfPage(page) === module.id),
    }),
  );
  const settings: OverviewPageSection = {
    title: { isSettings: true },
    pages: roots.filter(isSettingsPage),
  };
  return [...app, ...ofModules, settings].filter(
    (section) =>
      section.pages.length > 0 || section.title.category !== undefined,
  );
}

/** What the Overview lays out. */
export interface OverviewContent {
  /** In the sidebar's order. */
  pages: readonly MockupPageState[];
  categories: readonly MockupCategory[];
  modules: readonly MockupModule[];
  /** The height a page is drawn at, once it is known. */
  heightOf: (page: string) => number | undefined;
}

/**
 * Where every page of the mockup sits on the Overview, and the label of each
 * section: each section of the sidebar in rows of its own, each page the menu
 * shows on top followed by the pages under it. A mockup with neither
 * sections, modules nor Settings has no label.
 */
export function layoutOverview({
  pages,
  categories,
  modules,
  heightOf,
}: OverviewContent): OverviewLayout<OverviewSectionTitle> {
  const forest = pageForest(pages, {
    idOf: (page) => page.id,
    parentOf: (page) => page.parent,
  });
  const sections = overviewSections(categories, modules, forest.roots);
  const isSectioned =
    categories.length > 0 ||
    sections.some(({ title }) => title.module || title.isSettings);
  return layoutSections(
    sections.map(({ title, pages: roots }) => ({
      ...(isSectioned && { label: title }),
      pages: roots
        .flatMap((root) => [
          root,
          ...forest.descendants(root.id).map((child) => child.page),
        ])
        .map(({ id }) => ({ id, height: heightOf(id) })),
    })),
  );
}
