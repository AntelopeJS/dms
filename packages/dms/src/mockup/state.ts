import type { JsonObject } from "./json";
import type {
  MockupCategory,
  MockupFieldType,
  MockupHeaderAction,
  MockupIssue,
  MockupLivePage,
  MockupName,
  MockupNode,
  MockupPageLayout,
  MockupPageOptions,
  MockupTenant,
} from "./model";

/** A page as the viewer draws it. */
export interface MockupPageState {
  id: string;
  title: string;
  /** The id of the sidebar section the page is in; none for the default one. */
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
  /** The layout the page is drawn in; the dashboard frame of `DefaultLayout()` when absent. */
  layout?: MockupPageLayout;
  options: MockupPageOptions;
  /** Fixture references rewritten, controller blocks compiled. */
  tree: MockupNode[];
  /**
   * `tree` with each fixture named in the page's `liveRoutes` read from its
   * live route instead: what the viewer draws with Real data on. Present
   * only when the page has `liveRoutes`; its layout paths are `tree`'s.
   */
  realTree?: MockupNode[];
  livePage?: Pick<MockupLivePage, "ref">;
  /** The spec pointer of each node, keyed by its `DmsBlockPreview` layout path. */
  paths: Record<string, string>;
}

/** One side of a module's menu as the viewer draws it: its title, its sub-sections and the ids of its pages. */
export interface MockupModuleSide {
  title: string;
  /** The side's sub-sections, in menu order. */
  categories: MockupCategory[];
  /** The ids of the pages its root lists, in menu order: the manifest's with overrides in place. */
  pages: string[];
}

/**
 * A module as the viewer draws it: a menu root with its sub-sections under
 * the app's own menu.
 */
export interface MockupModule {
  /** The module's id: a catalog id, or the id a custom module has. */
  id: string;
  title: string;
  /** The catalog entry's icon; a custom module's own, else a default one. */
  icon: string;
  /** The npm package building the mockup installs; a custom module has none. */
  package?: string;
  /** The module's sub-sections, in menu order: the manifest's, none for a custom module. */
  categories: MockupCategory[];
  /** The ids of the pages its root lists, in menu order: the manifest's with overrides in place, or a custom module's list. */
  pages: string[];
  /** What the menu draws in SaaS mode in place of the sections and pages above; absent for a module with no tenant side. */
  tenant?: MockupModuleSide;
}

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
  /** The modules under the app's menu: catalog modules with their manifest pages, and the spec's own; absent when the spec lists none. */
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
  warnings: MockupIssue[];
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
