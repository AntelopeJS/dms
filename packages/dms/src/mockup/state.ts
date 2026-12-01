import type { JsonObject } from "./json";
import type {
  MockupCategory,
  MockupFieldType,
  MockupHeaderAction,
  MockupIssue,
  MockupWarning,
  MockupLivePage,
  MockupName,
  MockupNode,
  MockupPageLayout,
  MockupPageOptions,
  MockupTenant,
  ModuleSettingsPage,
  ModuleWidget,
} from "./model";

/** A page as the viewer draws it. */
export interface MockupPageState {
  id: string;
  title: string;
  /** Where the page lives. */
  place: MockupPagePlace;
  /** The id of the sidebar section the page is in; none for the default one, and for a page of a module. */
  category?: string;
  /** The sidebar leaves the page out. */
  menu?: false;
  /** The page is one sketch, drawn as its whole `tree`, inside the page header and the sidebar. */
  custom?: true;
  /**
   * The mockup drew the page, not the spec: the generated form page of a
   * table that opens its forms on pages. It has no spec page, so nothing on it
   * is edited or commented.
   */
  generated?: true;
  /** The page it is a sub-page of. */
  parent?: string;
  /**
   * Its route parameter, without the colon, and the id of the row it shows
   * while no link names one: the first of the first ancestor's rows it reads.
   */
  route?: { param: string; sample?: string };
  /** The pages it links to, in the spec's order. */
  links: string[];
  icon?: string;
  description?: string;
  /** The header buttons, each target's `page:<id>` link the viewer's URL of that page. */
  headerActions?: MockupHeaderAction[];
  /** The layout the page is drawn in; the dashboard frame of `DefaultLayout()` when absent. A settings page without a layout of its own takes `SettingsLayout()`. */
  layout?: MockupPageLayoutState;
  options: MockupPageOptions;
  /** Fixture references rewritten, controller blocks compiled. */
  tree: MockupNode[];
  /**
   * `tree` with each fixture named in the page's `liveRoutes` read from its
   * live route instead: what the viewer draws with Real data on. Present
   * only when the page has `liveRoutes`; its layout paths are `tree`'s.
   */
  realTree?: MockupNode[];
  /**
   * The route of the page's fixture batch, `?v=` the digest of its content
   * and of which fixtures a tenant sees only its own rows of, set by the
   * store: it changes with the fixtures the page reads, for every tenant.
   * Absent when the page reads none.
   */
  fixtures?: string;
  livePage?: Pick<MockupLivePage, "ref">;
  /** The spec pointer of each node, keyed by its `DmsBlockPreview` layout path. */
  paths: Record<string, string>;
}

/** A region of a custom layout as the viewer draws it: its markup checked, its height set. */
export interface MockupLayoutRegionState {
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
}

/** The aside of a custom layout as the viewer draws it: its sketch, its width and the side of the page it is on. */
export interface MockupLayoutAsideState extends MockupLayoutRegionState {
  width: number;
  side: "start" | "end";
}

/** A custom layout of the spec as the viewer draws the page that names it. */
export interface MockupCustomLayoutState {
  type: "custom";
  id: string;
  title: string;
  /** The dashboard's sidebar, top bar and page header stay around the page; false leaves them out, as `EmptyLayout` does. */
  dashboard: boolean;
  /** Drawn above the page. */
  header?: MockupLayoutRegionState;
  aside?: MockupLayoutAsideState;
  /** Drawn under the page. */
  footer?: MockupLayoutRegionState;
}

/**
 * The layout a page is drawn in: one of the DMS's, with its options, or the
 * custom layout the page names, resolved.
 */
export type MockupPageLayoutState =
  | Exclude<MockupPageLayout, { type: "custom" }>
  | MockupCustomLayoutState;

/**
 * A module as the viewer draws it, in the module store and in the sidebar: a
 * catalog module's fixed manifest, or a module the spec defines. It lists no
 * page: a page names its module in its `place`.
 */
export interface MockupModule {
  /** The module's id: a catalog id, or the id a custom module has. */
  id: string;
  title: string;
  /** The catalog entry's icon; a custom module's own, else a default one. */
  icon: string;
  description?: string;
  /** The npm package building the mockup installs; a custom module has none. */
  package?: string;
  /** Installing the module makes the app multi-tenant: the viewer shows it in SaaS mode. */
  tenancy?: true;
  /** What the module puts in the sidebar, in order. */
  widgets: ModuleWidget[];
  /** What the module adds under `/settings`. */
  settings: ModuleSettingsPage[];
}

/** Where in the menu an extended page is listed. */
export type MockupExtensionMenu = "app" | "settings" | { module: string };

/**
 * Where a page lives. `app`: the spec's sections, by `category`. `module`:
 * `/modules/<module>/...`, owner only. `settings`: `/settings/<id>`, under
 * the dashboard's Settings. `extension`: the existing page `target`, with
 * the blocks the spec's extending pages inject into it, listed where `menu`
 * says.
 */
export type MockupPagePlace =
  | { kind: "app" }
  | { kind: "module"; module: string }
  | { kind: "settings" }
  | { kind: "extension"; target: string; menu: MockupExtensionMenu };

/** A sidebar widget as the viewer draws it: its markup checked, its height set. */
export interface MockupSidebarWidgetState {
  id: string;
  title?: string;
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
}

/** The sidebar widgets as the viewer draws them, in order. */
export interface MockupSidebarState {
  widgets: MockupSidebarWidgetState[];
}

/** A field of an entity as the viewer draws it. */
export interface MockupEntityField {
  name: string;
  type: MockupFieldType;
  /** The entity a `ref` points to. */
  to?: string;
  /** The values an `enum` takes. */
  values?: string[];
}

/** An entity as the viewer draws it: its fields, and the rows the spec's fixtures give it. */
export interface MockupEntityState {
  name: string;
  tenantScoped?: true;
  /** `id` first (declared, else implied `{ name: "id", type: "string" }`), then the declared fields in spec order. */
  fields: MockupEntityField[];
  /** The rows of every fixture pointing to it, pages in spec order then fixture keys in order; a row whose `id` an earlier row has is dropped. */
  rows: JsonObject[];
  /** The ids of the pages holding a fixture that points to it, in spec order, each once. */
  pages: string[];
}

/** What the browser receives of a mockup. */
export interface MockupState {
  name: MockupName;
  title?: string;
  /** Increments on every read of `spec.json`. */
  revision: number;
  /** The sidebar's sections, in the menu's order; absent when the spec has none. */
  categories?: MockupCategory[];
  /** The sketches the sidebar draws below its own widgets; absent when the spec has none. */
  sidebar?: MockupSidebarState;
  /** The modules the spec installs, in its order: the module store lists them; absent when the spec lists none. */
  modules?: MockupModule[];
  /** The spec's entities, in spec order; absent when the spec has none. */
  entities?: MockupEntityState[];
  /** `fixtures.tenants` of the spec: the workspaces SaaS mode lists; absent when the spec has none. */
  tenants?: MockupTenant[];
  /** `data.connection` of the spec: the external connection the explorer introspects; absent when the spec has no `data`. */
  connection?: string;
  pages: MockupPageState[];
  /** Empty when the spec is valid. */
  issues: MockupIssue[];
  /** What the spec likely does not show as meant, such as a key a block does not know; the viewer draws it anyway. */
  warnings: MockupWarning[];
}

/** The parts of a {@link MockupState} a spec may leave out, each absent rather than undefined when it does. */
export type MockupStateParts = Pick<
  MockupState,
  | "title"
  | "categories"
  | "sidebar"
  | "modules"
  | "entities"
  | "tenants"
  | "connection"
>;

/** The parts `source` sets, without a key for one it leaves undefined. */
export function stateParts(source: MockupStateParts): MockupStateParts {
  const parts: MockupStateParts = {};
  if (source.title !== undefined) parts.title = source.title;
  if (source.categories !== undefined) parts.categories = source.categories;
  if (source.sidebar !== undefined) parts.sidebar = source.sidebar;
  if (source.modules !== undefined) parts.modules = source.modules;
  if (source.entities !== undefined) parts.entities = source.entities;
  if (source.tenants !== undefined) parts.tenants = source.tenants;
  if (source.connection !== undefined) parts.connection = source.connection;
  return parts;
}
