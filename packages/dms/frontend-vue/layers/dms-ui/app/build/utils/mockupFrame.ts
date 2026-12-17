import { textDigest } from "../../../../dms-core/app/utils/textDigest";
import {
  isPreviewTheme,
  type PreviewNode,
  type PreviewSketch,
  type PreviewTheme,
} from "./blockPreview";
import {
  previewRenderMessage,
  type PreviewNavigation,
  type PreviewRenderMessage,
  type PreviewSidebarWidget,
  type PreviewWorkspace,
} from "./blockPreviewMessages";
import type {
  PreviewDockWidget,
  PreviewTopBarAction,
} from "./blockPreviewNavigation";
import type {
  MockupDockWidgetState,
  MockupPopoverState,
  MockupTopBarActionState,
} from "./mockupChrome";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
  MockupSidebarWidget,
} from "./mockup";
import {
  activeModule,
  isAppPage,
  settingsNavigation,
  storeModules,
} from "./mockupModuleNavigation";
import type { PreviewFixtureBatch } from "./previewFixtureAnswers";
import type { PreviewHeader } from "./previewHeader";
import { groupSections } from "./mockupSections";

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

/** The least zoom the whole-page fit goes down to. */
export const WHOLE_PAGE_MIN_ZOOM = 0.1;

/**
 * The largest zoom, never above 100%, at which a frame of `frame` pixels shows
 * whole in a canvas of `canvas` pixels, its width and its full height. It stops
 * at {@link WHOLE_PAGE_MIN_ZOOM}: below it the page overflows the canvas and
 * the caller aligns it to the top. A canvas with no size yet gives 100%.
 */
export function wholePageZoom(
  canvas: { width: number; height: number },
  frame: { width: number; height: number },
): number {
  if (canvas.width <= 0 || canvas.height <= 0) return 1;
  if (frame.width <= 0 || frame.height <= 0) return 1;
  return Math.max(
    WHOLE_PAGE_MIN_ZOOM,
    Math.min(1, canvas.width / frame.width, canvas.height / frame.height),
  );
}

/** The icon a page shows above its Overview frame: its own, else a file, as the preview's sidebar draws it. */
export function mockupPageIcon(page: Pick<MockupPageState, "icon">): string {
  return page.icon ?? PAGE_ICON;
}

type NavigationPage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "category" | "menu" | "parent" | "place"
>;

/**
 * The titles of the pages a mockup of an existing app builds, in the spec's
 * order: each page it converted from a live page, which the build updates,
 * and each new one, never a table's generated form page. Undefined for a
 * mockup that is one converted page, whose build targets that page, and for
 * a mockup with no converted page, which is built whole.
 */
export function pagesToBuild(
  pages: readonly Pick<MockupPageState, "title" | "built" | "generated">[],
): string[] | undefined {
  const own = pages.filter((page) => page.generated !== true);
  if (own.length < 2 || !own.some((page) => page.built?.kind === "copy")) {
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
  /** Sketches the spec adds among the sidebar's widgets. */
  widgets?: readonly MockupSidebarWidget[];
  /** Buttons the spec adds to the top bar, after the real header actions. */
  topBarActions?: readonly MockupTopBarActionState[];
  /** Chips the spec adds to the dock, after the real app widgets. */
  dockWidgets?: readonly MockupDockWidgetState[];
  /** The mockup's modules, installed or to install: the Modules button counts them and the store lists them. */
  modules?: readonly MockupModule[];
  /** The catalog modules the mockup lacks: the sidebar, the top bar and the dock draw nothing of theirs. */
  absentModules?: readonly string[];
  /** The dashboard's real settings, whose menu the settings navigation beside a settings page lists. */
  settings?: MockupSettings;
  /** Whether the module store is open in place of the page. */
  isStoreOpen?: boolean;
  /** The workspace the switcher widget lists and the banner names; none when absent. */
  workspace?: PreviewWorkspace;
}

/** What the frame of one page draws besides its menu: the sidebar's sketches and workspace, which differ by tenant and by page, and the top bar's and the dock's. */
export type MockupSidebarExtras = Pick<
  MockupNavigationSource,
  "widgets" | "workspace" | "topBarActions" | "dockWidgets"
>;

function chromeSketch(sketch: MockupPopoverState): PreviewSketch {
  return {
    html: sketch.html,
    height: sketch.height,
    ...(sketch.css !== undefined && { css: sketch.css }),
  };
}

function topBarAction(action: MockupTopBarActionState): PreviewTopBarAction {
  return {
    id: action.id,
    icon: action.icon,
    label: action.label,
    ...(action.badge !== undefined && { badge: action.badge }),
    ...(action.page !== undefined && { page: action.page }),
    ...(action.popover && { popover: chromeSketch(action.popover) }),
  };
}

function dockWidget(widget: MockupDockWidgetState): PreviewDockWidget {
  return {
    ...chromeSketch(widget),
    id: widget.id,
    icon: widget.icon,
    label: widget.label,
    ...(widget.badge !== undefined && { badge: widget.badge }),
    ...(widget.popover && { popover: chromeSketch(widget.popover) }),
  };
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

/**
 * The mockup's pages as the preview's sidebar lists them: the app's pages
 * under their sections, each with its icon. A page of Settings, and one that
 * extends a Settings page, is never in the sidebar, as the dashboard's has no
 * Settings entry: the settings navigation, which `settingsNav` carries, and
 * the Overview list them. A page with `menu: false` is left out, and while it
 * is the current one, its nearest listed parent is. A page of a module is
 * never in the app's menu: while one is current, the sidebar draws as inside
 * that module, its pages in place of the app's menu. The modules the mockup
 * lists fill the Modules button and the module store; the mockup's own
 * sketches follow.
 */
export function mockupNavigation(
  source: MockupNavigationSource,
): PreviewNavigation {
  const modules = source.modules ?? [];
  const sections = groupSections(
    source.categories,
    source.pages.filter((page) => page.menu !== false && isAppPage(page)),
    (page) => page.category,
  );
  const settingsNav = settingsNavigation(source.settings, source.pages);
  const isStore = source.isStoreOpen === true;
  const module = isStore
    ? undefined
    : activeModule(modules, source.pages, source.active);
  return {
    title: source.title,
    sections: sections.map((section) => ({
      ...(section.category && { category: section.category }),
      items: section.pages.map((page) => ({
        id: page.id,
        label: page.title,
        icon: page.icon,
      })),
    })),
    ...(settingsNav.length > 0 && { settingsNav }),
    ...(module && { module }),
    ...(modules.length > 0 && {
      modules: storeModules(modules, source.pages),
    }),
    ...(isStore && { store: true as const }),
    ...(source.absentModules &&
      source.absentModules.length > 0 && {
        absentModules: [...source.absentModules],
      }),
    active: isStore ? undefined : menuEntryOf(source.pages, source.active),
    ...(source.editable && { editable: true }),
    ...sidebarExtras(source),
  };
}

/**
 * What the preview's frame draws besides its menu: the spec's sidebar
 * sketches, in SaaS mode the workspace switcher, and the top bar's actions and
 * the dock's chips the spec adds. Each is absent when there is none.
 */
export function sidebarExtras(
  source: MockupSidebarExtras,
): Pick<
  PreviewNavigation,
  "widgets" | "workspace" | "topBarActions" | "dockWidgets"
> {
  return {
    ...(source.widgets &&
      source.widgets.length > 0 && {
        widgets: source.widgets.map(sidebarWidget),
      }),
    ...(source.topBarActions &&
      source.topBarActions.length > 0 && {
        topBarActions: source.topBarActions.map(topBarAction),
      }),
    ...(source.dockWidgets &&
      source.dockWidgets.length > 0 && {
        dockWidgets: source.dockWidgets.map(dockWidget),
      }),
    ...(source.workspace && { workspace: source.workspace }),
  };
}

/**
 * What the blocks a render draws are of: the page, as one tenant sees it when
 * SaaS mode is on, on its fixtures, as `tree` draws it and
 * `params` fill it. Another page, tenant, tree or row remounts the
 * blocks, which read their options once when they mount; a change of the
 * fixtures alone leaves the scope as it was, and the blocks read them again
 * in place.
 */
export function mockupRenderScope(
  pageId: string,
  tenant: string | undefined,
  tree: readonly PreviewNode[],
  params?: Record<string, string>,
): string {
  return JSON.stringify([
    pageId,
    tenant ?? null,
    textDigest(JSON.stringify([tree, params ?? null])),
  ]);
}

/** What a render brings besides the page's tree. */
export interface MockupRenderData {
  /** What the blocks are of; a render with none remounts them. */
  scope?: string;
  /** The fixtures the page reads, which the frame answers its blocks' reads from. */
  fixtures?: PreviewFixtureBatch;
}

/** `message` naming what its blocks are of and carrying the fixtures they read. */
export function withRenderData(
  message: PreviewRenderMessage,
  data: MockupRenderData,
): PreviewRenderMessage {
  return {
    ...message,
    ...(data.scope !== undefined && { scope: data.scope }),
    ...(data.fixtures && { fixtures: data.fixtures }),
  };
}

/** What a render reads besides the page: the route values its blocks read, and the only color mode of the mockup's design system. */
interface RenderRoute {
  params?: Record<string, string>;
  query?: Record<string, string>;
  fixed?: PreviewTheme;
}

/**
 * The theme the preview draws `page` in: the only mode of the mockup's design
 * system, `fixed`, which no page overrides; else the page's own theme; else
 * the canvas's `scheme`.
 */
function pageTheme(
  page: MockupPageState,
  scheme: PreviewTheme,
  fixed?: PreviewTheme,
): PreviewTheme {
  if (fixed !== undefined) return fixed;
  return isPreviewTheme(page.options.theme) ? page.options.theme : scheme;
}

function renderIn(
  scheme: PreviewTheme,
  page: MockupPageState,
  tree: PreviewNode[],
  navigation: PreviewNavigation,
  { params, query, fixed }: RenderRoute,
): PreviewRenderMessage {
  return previewRenderMessage({
    ...(params && { params }),
    ...(query && { query }),
    tree,
    theme: pageTheme(page, scheme, fixed),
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

/**
 * What the preview draws for a page of the mockup: `tree`, the page's own or
 * its live one, in the theme {@link pageTheme} gives, `fixed` being the only
 * mode of the mockup's design system, and its locale,
 * inside `navigation`, under the page header its spec writes, in the page's
 * layout, its blocks' `{{params.X}}` tokens filled with `params`, and the
 * page's URL query `query`.
 */
export function mockupPageRender(
  page: MockupPageState,
  tree: PreviewNode[],
  navigation: PreviewNavigation,
  scheme: PreviewTheme,
  {
    params,
    query,
    fixed,
  }: {
    params?: Record<string, string>;
    query?: Record<string, string>;
    fixed?: PreviewTheme;
  } = {},
): PreviewRenderMessage {
  return renderIn(scheme, page, tree, navigation, { params, query, fixed });
}

/**
 * What the preview draws while the module store is open: no block, the
 * store under `header`, inside `navigation`, in the theme {@link pageTheme}
 * gives and the locale of `page`, the page the viewer would otherwise show.
 */
export function mockupStoreRender(
  page: MockupPageState,
  navigation: PreviewNavigation,
  header: PreviewHeader,
  scheme: PreviewTheme,
  fixed?: PreviewTheme,
): PreviewRenderMessage {
  return previewRenderMessage({
    tree: [],
    theme: pageTheme(page, scheme, fixed),
    locale: page.options.locale,
    padding: true,
    navigation,
    header,
  });
}
