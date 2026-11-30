import { isPreviewTheme, type PreviewNode } from "./blockPreview";
import {
  previewRenderMessage,
  type PreviewNavigation,
  type PreviewNavigationModule,
  type PreviewNavigationSection,
  type PreviewRenderMessage,
  type PreviewSidebarWidget,
  type PreviewWorkspace,
} from "./blockPreviewMessages";
import type {
  MockupCategory,
  MockupModule,
  MockupModuleSide,
  MockupPageState,
  MockupSidebarWidget,
} from "./mockup";
import { groupSections } from "./mockupSections";
import { type MockupTenancy, SINGLE_TENANCY } from "./mockupTenancy";
import { currentSketchScheme } from "./sketch";

const HOME_ICON = "i-ph-house-light";
/** What the preview's sidebar draws for a page without an icon. */
const PAGE_ICON = "i-ph-file-light";

/**
 * The height, in the frame's own pixels, at which a page fills a canvas that
 * shows `visible` pixels of it at `scale`. Rounded down, so the shrunk frame
 * never overflows the canvas and raises a scrollbar of its own.
 */
export function fillingHeight(visible: number, scale: number): number {
  if (visible <= 0 || scale <= 0) return 0;
  return Math.floor(visible / scale);
}

/**
 * The icon the preview's sidebar gets for the page at `index`: its own, else
 * a house for the first page; none for another page, which the sidebar draws
 * as a file.
 */
function sidebarIcon(
  page: Pick<MockupPageState, "icon">,
  index: number,
): string | undefined {
  return page.icon ?? (index === 0 ? HOME_ICON : undefined);
}

/** The icon the page at `index` shows, in the preview's sidebar and above its Overview frame. */
export function mockupPageIcon(
  page: Pick<MockupPageState, "icon">,
  index: number,
): string {
  return sidebarIcon(page, index) ?? PAGE_ICON;
}

type NavigationPage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "category" | "menu" | "parent"
>;

/**
 * The titles of the pages a mockup of an existing app builds, in the spec's
 * order: each page it converted from a live page, which the build updates,
 * and each new one, never a table's generated form page. Undefined for a
 * mockup that is one converted page, whose build targets that page, and for
 * a mockup with no converted page, which is built whole.
 */
export function pagesToBuild(
  pages: readonly Pick<MockupPageState, "title" | "livePage" | "generated">[],
): string[] | undefined {
  const own = pages.filter((page) => page.generated !== true);
  if (own.length < 2 || !own.some((page) => page.livePage !== undefined)) {
    return undefined;
  }
  return own.map((page) => `"${page.title}"`);
}

/** What the preview's sidebar lists of a mockup. */
export interface MockupNavigationSource {
  title: string;
  categories: readonly MockupCategory[];
  pages: readonly NavigationPage[];
  /** The page drawn as the current one. */
  active: string | undefined;
  /** Whether the sidebar edits its sections. */
  editable?: boolean;
  /** Sketches the sidebar draws among its widgets. */
  widgets?: readonly MockupSidebarWidget[];
  /** The modules under the app's menu, each listing the pages it holds. */
  modules?: readonly MockupModule[];
  /** How the mockup is seen: in SaaS mode a module with a tenant side draws it in place of its platform side. Single-tenant when absent. */
  tenancy?: MockupTenancy;
  /** The workspace switcher and the banner SaaS mode draws; none when absent. */
  workspace?: PreviewWorkspace;
}

function sidebarWidget(widget: MockupSidebarWidget): PreviewSidebarWidget {
  return {
    id: widget.id,
    html: widget.html,
    height: widget.height,
    ...(widget.css !== undefined && { css: widget.css }),
    ...(widget.title !== undefined && { caption: widget.title }),
  };
}

/**
 * The entry of the sidebar that stands for the page `id`: its own, else its
 * nearest parent's that the sidebar lists, as the dashboard keeps a list's
 * entry lit on its detail page.
 */
function menuEntryOf(
  pages: readonly NavigationPage[],
  id: string | undefined,
): string | undefined {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const seen = new Set<string>();
  for (let at = id; at !== undefined && !seen.has(at);) {
    const page = byId.get(at);
    if (!page) return undefined;
    if (page.menu !== false) return page.id;
    seen.add(at);
    at = page.parent;
  }
  return undefined;
}

/** The side of `module` the menu draws: its tenant side in SaaS mode when it has one, else its platform side. */
function sideOf(
  module: MockupModule,
  tenancy: MockupTenancy,
): MockupModuleSide {
  return tenancy.mode === "saas" && module.tenant ? module.tenant : module;
}

/**
 * A module as the sidebar lists it: the root pages of its side as a section
 * with no category, then each category that holds a page. A page the module
 * lists and the mockup lacks, or with `menu: false`, is left out.
 */
function moduleNavigation(
  module: MockupModule,
  pages: ReadonlyMap<string, NavigationPage>,
  tenancy: MockupTenancy,
): PreviewNavigationModule {
  const side = sideOf(module, tenancy);
  const listed = side.pages.flatMap((id) => {
    const page = pages.get(id);
    return page && page.menu !== false ? [page] : [];
  });
  const sectionOf = (
    pagesIn: readonly NavigationPage[],
    category?: MockupCategory,
  ): PreviewNavigationSection[] =>
    pagesIn.length === 0
      ? []
      : [
          {
            ...(category && { category }),
            items: pagesIn.map((page) => ({
              id: page.id,
              label: page.title,
              icon: page.icon,
            })),
          },
        ];
  return {
    id: module.id,
    title: side.title,
    icon: module.icon,
    sections: [
      ...sectionOf(
        listed.filter(
          (page) =>
            !side.categories.some((category) => category.id === page.category),
        ),
      ),
      ...side.categories.flatMap((category) =>
        sectionOf(
          listed.filter((page) => page.category === category.id),
          category,
        ),
      ),
    ],
  };
}

/**
 * The mockup's pages as the preview's sidebar lists them: under their
 * sections, each page with its icon, and `active` as the current one. A page with `menu: false`
 * is left out, and while it is the current one, its nearest listed parent is.
 * A page a module lists, on either side, belongs to that module: it leaves
 * the sections and is listed under the module, which follows them in
 * `modules` order, drawing its tenant side in SaaS mode. The
 * mockup's sidebar widgets follow, each `title` the caption over it.
 */
export function mockupNavigation(
  source: MockupNavigationSource,
): PreviewNavigation {
  const modules = source.modules ?? [];
  const byId = new Map(source.pages.map((page) => [page.id, page]));
  const tenancy = source.tenancy ?? SINGLE_TENANCY;
  const inModule = new Set(
    modules.flatMap((module) => [
      ...module.pages,
      ...(module.tenant?.pages ?? []),
    ]),
  );
  const indexed = source.pages
    .map((page, index) => ({ page, index }))
    .filter(({ page }) => page.menu !== false && !inModule.has(page.id));
  const sections = groupSections(
    source.categories,
    indexed,
    ({ page }) => page.category,
  );
  return {
    title: source.title,
    sections: sections.map((section) => ({
      ...(section.category && { category: section.category }),
      items: section.pages.map(({ page, index }) => ({
        id: page.id,
        label: page.title,
        icon: sidebarIcon(page, index),
      })),
    })),
    ...(modules.length > 0 && {
      modules: modules.map((module) => moduleNavigation(module, byId, tenancy)),
    }),
    active: menuEntryOf(source.pages, source.active),
    ...(source.editable && { editable: true }),
    ...(source.widgets &&
      source.widgets.length > 0 && {
        widgets: source.widgets.map(sidebarWidget),
      }),
    ...(source.workspace && { workspace: source.workspace }),
  };
}

/**
 * What the preview draws for a page of the mockup: `tree`, the page's own or
 * its live one, in the page's theme, else the dashboard's, and its locale,
 * inside `navigation`, under the page header its spec writes, in the page's
 * layout, its blocks' `{{params.X}}` tokens filled with `params`, and the
 * page's URL query `query`.
 */
export function mockupPageRender(
  page: MockupPageState,
  tree: PreviewNode[],
  navigation: PreviewNavigation,
  params?: Record<string, string>,
  query?: Record<string, string>,
): PreviewRenderMessage {
  return previewRenderMessage({
    ...(params && { params }),
    ...(query && { query }),
    tree,
    theme: isPreviewTheme(page.options.theme)
      ? page.options.theme
      : currentSketchScheme(),
    locale: page.options.locale,
    padding: page.options.padding ?? true,
    navigation,
    header: {
      title: page.title,
      icon: page.icon,
      description: page.description,
      actions: page.headerActions,
    },
    ...(page.layout && { pageLayout: page.layout }),
  });
}
