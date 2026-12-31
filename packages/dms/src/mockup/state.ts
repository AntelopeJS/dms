import type { RegisteredPage, RegisteredSettings } from "../types";
import type { JsonObject } from "./json";
import type { MockupModuleComponent } from "./module-component";
import type { StateWindowType } from "./page-states";
import type { MockupSettingsSection } from "./settings-sections";
import type {
  MockupCategory,
  MockupFieldType,
  MockupHeaderAction,
  MockupIssue,
  MockupWarning,
  MockupName,
  MockupNode,
  MockupPageLayout,
  MockupPageOptions,
  MockupSidebarWorkspace,
  MockupSpace,
  MockupTenant,
} from "./model";

/** Why the built page of a mockup page cannot be read now, so the page cannot be synced from it. */
export interface BuiltPageUnreadable {
  /** `builder_off`: the builder does not run; `not_found`: it has no such page; `unreadable`: it cannot read the page's file. */
  reason: "builder_off" | "not_found" | "unreadable";
  message: string;
}

/** A block of a mockup page that its built page does not hold as it is: syncing the page loses it. */
export interface MockupLocalBlock {
  /** `added`: the built page has no such block; `changed`: it holds it otherwise. */
  change: "added" | "changed";
  /** The node's JSON pointer in `spec.json`. */
  pointer: string;
  type?: string;
  id?: string;
  /** The block's id in the built page and its parents', `/`-joined; absent on a block added. */
  key?: string;
}

/** A block of a built page that its mockup page no longer holds: a build removes it. */
export interface MockupRemovedBlock {
  id: string;
  /** The block's id in the built page and its parents', `/`-joined. */
  key: string;
  type?: string;
  /** The title it is built with. */
  title?: string;
}

/** What a page shows of itself above its blocks. */
export type MockupPageDetail = "title" | "icon" | "description";

/** How a mockup page stands against the page the app has built. */
export type MockupBuiltRelation =
  | { kind: "none" }
  | {
      /** `copy`: the page copies a built page (`livePage`); `extension`: it adds blocks to one (`extends`). */
      kind: "copy" | "extension";
      /** The built page's builder ref; absent when the builder lists no page the extension names. */
      ref?: string;
      /** The built page's version the mockup records: `livePage.version`, or the extension's `sourceVersion`. */
      recorded?: string;
      /** When the recorded version was recorded or last changed, an ISO 8601 date and time; absent for an extension and for a page recorded before dates were kept. */
      recordedAt?: string;
      /** The built page's version now; absent while it cannot be read. */
      current?: string;
      /** The built page moved past the recorded version. */
      builtChanged: boolean;
      /**
       * The mockup changed or extended the page: it holds a block the built
       * page lacks, or, while the built page did not change, differs from it
       * in any block, title, icon or description. Once the built page
       * changed, a block both hold differently counts as the build's change.
       */
      editedLocally: boolean;
      /** The blocks the mockup added or changed, which a sync loses, in spec order. */
      localBlocks: MockupLocalBlock[];
      /** The blocks the mockup removed, those of a removed block left out; absent when there is none, for an extension, and once the built page changed. */
      removedBlocks?: MockupRemovedBlock[];
      /** What the mockup changed of the page beside its blocks; absent when nothing, for an extension, and once the built page changed. */
      changedDetails?: MockupPageDetail[];
      /** Set while the built page cannot be read: the page cannot be synced then. */
      unreadable?: BuiltPageUnreadable;
    };

/** A related page's relation: the kinds a sync applies to. */
export type MockupBuiltLink = Exclude<MockupBuiltRelation, { kind: "none" }>;

/** A page as the viewer draws it. */
export interface MockupPageState {
  id: string;
  title: string;
  /** Where the page lives. */
  place: MockupPagePlace;
  /** The id of the sidebar section the page is in; none for the default one, and for a page of a module. */
  category?: string;
  /** The id of the space the page is in: the one its spec page names, else its host's for a generated page, else the first; none when the spec has no spaces. */
  space?: string;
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
   * The route of the page's fixture batch, `?v=` the digest of its content
   * and of which fixtures a tenant sees only its own rows of, set by the
   * store: it changes with the fixtures the page reads, for every tenant.
   * Absent when the page reads none.
   */
  fixtures?: string;
  /** How the page stands against the page the app built that it copies or extends; absent when it relates to none. */
  built?: MockupBuiltLink;
  /** The spec pointer of each node, keyed by its `DmsBlockPreview` layout path. */
  paths: Record<string, string>;
  /** The states its spec page writes as objects, in the spec's order; absent when it writes none. A sketch's states are its sketch's own. */
  states?: MockupPageStateEntry[];
}

/** A named state of a page, which the viewer draws in place of the page while it is picked. */
export interface MockupPageStateEntry {
  /** Its key in the page's `states`. */
  name: string;
  title: string;
  description?: string;
  /** The window the state opens over the page: its kind and title. */
  window?: { type: StateWindowType; title: string };
  /** The page's tree as the state changes it, the window it opens as the last root. */
  tree: MockupNode[];
  /** The spec pointer of each node the spec holds, keyed by layout path: in the page, or in the change that added it. */
  paths: Record<string, string>;
  /** The page's header buttons as the state changes them. */
  headerActions?: MockupHeaderAction[];
  /** The route of the state's fixture batch, as {@link MockupPageState.fixtures}. */
  fixtures?: string;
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

/** The root a module registers with `RegisterModule`, as the runtime holds it. */
export interface MockupModuleRoot {
  id: string;
  /** As registered, an i18n key (`$page.x.title`) included: the viewer resolves it as the menu does. */
  title: string;
  icon?: string;
  description?: string;
}

/** A page an installed module owns outside `/settings`. */
export interface MockupModulePage {
  /** The page's full id, such as `saas.billing`. */
  id: string;
  title: string;
  icon?: string;
  description?: string;
  /** The full id of the category the page is filed under. */
  category?: string;
  /** The keys of the blocks the page declares. */
  blocks: string[];
}

/** A category an installed module registers outside `/settings`, a heading of its root's menu. */
export interface MockupModuleCategory {
  /** The category's full id, such as `saas.billing`. */
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  /** The full id of the category it is filed under. */
  category?: string;
}

/** A `RegisterPageExtension` an installed module registers: the extension's name and the full id of the page it extends. */
export interface MockupModuleExtension {
  name: string;
  target: string;
}

/** A category or a page an installed module adds under the settings root. */
export interface MockupModuleSetting {
  /** The entry's full id, such as `settings.workspace.billing`. */
  id: string;
  title: string;
  icon?: string;
  kind: "category" | "page";
  /** The full id of the category it is filed under. */
  category?: string;
}

/** A module the spec defines, listed in the module store. */
export interface MockupCustomModule {
  kind: "custom";
  id: string;
  title: string;
  /** The module's own icon, else a default one. */
  icon: string;
  description?: string;
  /** Whether the project runs it: a `RegisterModule` root with its id is registered, as the build creates it. */
  installed: boolean;
}

/** A catalog module the project does not run: what the module store offers, and the command that installs it. */
export interface MockupMissingModule {
  kind: "catalog";
  installed: false;
  /** The catalog id, which is the id of the module's `RegisterModule` root. */
  id: string;
  /** The npm package that installs it. */
  package: string;
  /** The catalog entry's icon. */
  icon: string;
  /** The store's i18n key for the module's name. */
  title: string;
  /** The package's npm description, when npm can say. */
  description?: string;
  /** The command that adds it in this project: `ajs project modules add <package>`, or `pnpm add <package>` in an embedded one. */
  command: string;
  /** What is left to do by hand after the command, in an embedded project, whose module list the store cannot write: the store card then offers no Install. */
  manual?: string;
}

/** A catalog module the project runs, with what it registers in the DMS runtime. */
export interface MockupInstalledModule {
  kind: "catalog";
  installed: true;
  id: string;
  package: string;
  /** The module root's icon, as registered; the catalog entry's when the root has none. */
  icon: string;
  /** The module root's title, as registered. */
  title: string;
  /** The module root's description, as registered; the package's npm description when the root has none. */
  description?: string;
  /** The module owns a tenant access gate: the viewer shows the app in SaaS mode. */
  tenancy?: true;
  root?: MockupModuleRoot;
  /** The categories it registers outside `/settings`, in menu order; the pages are filed under them. */
  categories: MockupModuleCategory[];
  /** The pages it owns outside `/settings`, in menu order. */
  pages: MockupModulePage[];
  extensions: MockupModuleExtension[];
  settings: MockupModuleSetting[];
}

/**
 * A module as the viewer draws it, in the module store and the sidebar: a
 * module the spec defines, or a catalog module, which is either missing from
 * the project or running and read from the runtime's registries. It lists
 * no page of the spec: a page names its module in its `place`.
 */
export type MockupModule =
  | MockupCustomModule
  | MockupMissingModule
  | MockupInstalledModule;

/** Where in the menu an extended page is listed. */
export type MockupExtensionMenu = "app" | "settings" | { module: string };

/**
 * Where a page lives. `app`: the spec's sections, by `category`. `module`:
 * `/modules/<module>/...`, owner only. `settings`: `/settings/<id>`, or
 * `/settings/user/<id>` and `/settings/workspace/<id>` for a `section`, under
 * the dashboard's Settings; no `section` is a page filed directly under the
 * settings root. `extension`: the existing page `target`, with the blocks the
 * spec's extending pages inject into it, listed where `menu` says.
 */
export type MockupPagePlace =
  | { kind: "app" }
  | { kind: "module"; module: string }
  | { kind: "settings"; section?: MockupSettingsSection }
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
  /** The workspace the sidebar header names, as the spec writes it; absent when it names none. */
  workspace?: MockupSidebarWorkspace;
}

/** A sketch a click opens in a popover, as the viewer draws it: its markup checked, its height set. */
export interface MockupPopoverState {
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
}

/** A top bar action as the viewer draws it. */
export interface MockupTopBarActionState {
  id: string;
  icon: string;
  label: string;
  badge?: "dot" | number;
  /** The id of the spec page the click opens: the `<id>` of the spec's `target.url`. */
  page?: string;
  popover?: MockupPopoverState;
}

/** The top bar's actions as the viewer draws them, in order. */
export interface MockupTopBarState {
  actions: MockupTopBarActionState[];
}

/** A dock widget as the viewer draws it: the card its chip unfolds, and the popover a click opens. */
export interface MockupDockWidgetState {
  id: string;
  icon: string;
  label: string;
  badge?: "dot";
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
  popover?: MockupPopoverState;
}

/** The dock's widgets as the viewer draws them, in order. */
export interface MockupDockState {
  widgets: MockupDockWidgetState[];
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
  /**
   * Names what draws the first page as the spec holds it, which an image of
   * that page is uploaded with: the server refuses one drawn from a spec that
   * changed since. Absent when the spec has no first page.
   */
  firstPageDrawing?: string;
  /** True while `spec.json` is gone, as when the mockup is deleted or its folder renamed outside the dashboard; absent otherwise. */
  specMissing?: true;
  /** Why `spec.json` does not read, while it does not: the pages are the last ones that read, and a write over it clears it; absent otherwise. */
  specUnreadable?: string;
  /** The spaces of the mockup, each a device or an audience whose pages the Studio shows apart; absent when the spec has none. */
  spaces?: MockupSpace[];
  /** The sidebar's sections, in the menu's order; absent when the spec has none. */
  categories?: MockupCategory[];
  /** The sketches the sidebar draws below its own widgets; absent when the spec has none. */
  sidebar?: MockupSidebarState;
  /** The actions the top bar draws beside the dashboard's own header actions, in every page; absent when the spec has none. */
  topBar?: MockupTopBarState;
  /** The chips the dock draws beside the installed modules' app widgets, in every page; absent when the spec has none. */
  dock?: MockupDockState;
  /** The mockup's modules: the catalog modules the project runs, then the spec's own, in its order, those the project does not run marked to install. The module store lists them; absent when there is none. */
  modules?: MockupModule[];
  /** The spec's entities, in spec order; absent when the spec has none. */
  entities?: MockupEntityState[];
  /** `fixtures.tenants` of the spec: the workspaces SaaS mode lists; absent when the spec has none. */
  tenants?: MockupTenant[];
  /** `data.connection` of the spec: the external connection the explorer introspects; absent when the spec has no `data`. */
  connection?: string;
  /** The dashboard's real settings, read from the registries: its menu and its pages, which the viewer draws as they are, the spec's settings pages among them. Absent while the settings root is not registered. */
  settings?: RegisteredSettings;
  /** The pages the installed modules own outside the settings, read from the registries with every extension assembled in, which the viewer draws read-only as they are. Absent when no installed module owns one. */
  modulePages?: RegisteredPage[];
  /** The custom components the project's modules register, each with its module, which the Components tab draws beside the block types. Absent when no module registers one. */
  moduleComponents?: MockupModuleComponent[];
  /** The ids of the catalog modules the mockup lacks, neither run by the project nor listed by the spec: the sidebar draws no widget of theirs. Absent when the mockup has them all, or the catalog was not read. */
  absentModules?: string[];
  pages: MockupPageState[];
  /** Empty when the spec is valid. */
  issues: MockupIssue[];
  /** What the spec likely does not show as meant, such as a key a block does not know; the viewer draws it anyway. */
  warnings: MockupWarning[];
}

const STATE_PART_KEYS = [
  "title",
  "spaces",
  "categories",
  "sidebar",
  "topBar",
  "dock",
  "modules",
  "entities",
  "tenants",
  "connection",
  "settings",
  "modulePages",
  "moduleComponents",
  "absentModules",
] as const satisfies readonly (keyof MockupState)[];

/** The parts of a {@link MockupState} a spec may leave out, each absent rather than undefined when it does. */
export type MockupStateParts = Pick<
  MockupState,
  (typeof STATE_PART_KEYS)[number]
>;

/** The parts `source` sets, without a key for one it leaves undefined. */
export function stateParts(source: MockupStateParts): MockupStateParts {
  const parts: MockupStateParts = {};
  for (const key of STATE_PART_KEYS) {
    if (source[key] !== undefined) {
      Object.assign(parts, { [key]: source[key] });
    }
  }
  return parts;
}
