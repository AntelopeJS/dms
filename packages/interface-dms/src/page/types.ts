import type { ControllerClass } from "@antelopejs/interface-api";
import type { User } from "../auth/db";
import type {
  Action,
  Component,
  ComponentInfo,
  ComponentInfoSerialized,
  PlacementSide,
} from "../component";
import type { RoleModel, TenantMemberModel } from "../db";
import type { Permission } from "../permissions";
import type { PermissionsResolverContext } from "../permissions-resolver";
import type { MaybePromise } from "../types";
import type { PageLiveOptions } from "./live-options";
import type {
  MenuItemType,
  MenuItemVariant,
  MenuItemStatus,
  MenuItemQuery,
} from "./menu-items";

export type * from "./menu-items";

export type * from "./live-options";

export * from "./module-info";

export type { MaybePromise };

/** Cleanup callback returned by a PageSetupFunction. Called on page unmount. */
export type PageSetupCleanup = () => void;

/**
 * Context passed to a PageSetupFunction. Use on(component, event, handler)
 * to subscribe (returns an unsubscribe). Use emit(component, event, data) to
 * dispatch on the shared window event bus.
 */
export interface PageSetupContext {
  pageInfo: PageInfo;
  /** The caller's effective permission ids, current at each read. */
  permissions: Set<string>;
  /**
   * Calls `handler` with the event's `data` each time the component whose id is
   * `component` sends `event`. A page's own component has its static field name
   * as id. The subscription ends with the page, or when the returned function
   * is called.
   */
  on(
    component: string,
    event: string,
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- The public event bus carries contributor-defined event data; narrowing it would break handlers for arbitrary event payloads.
    handler: (data: unknown) => void,
  ): () => void;
  /**
   * Sends `event` as if `component` had sent it, so the watches on that
   * component run too. Does nothing during server rendering.
   */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- The public event bus forwards arbitrary contributor payloads without imposing a shared event schema.
  emit(component: string, event: string, data?: unknown): void;
}

/**
 * Page-level setup function referenced by MenuOptions.setupId. Registered on
 * the frontend via useDefinedFunctions().registerFunction(). Runs in
 * onMounted; cleanup runs on onUnmounted.
 *
 * Returns `void` rather than `undefined`, which lets callers omit a return
 * statement entirely.
 */
export type PageSetupFunction = (
  context: PageSetupContext,
) => MaybePromise<PageSetupCleanup | void>;

/**
 * What a page needs to open, checked by the frontend. A page that fails one of
 * them shows "Page not found", unless `redirectTo` is set.
 */
export interface PageValidation {
  /** Query parameters the page needs, each with a non-empty value. */
  requiredQueryParams?: string[];
  /**
   * Id of a validation function the frontend registers. The page passes while
   * no function is registered under it.
   */
  customFunctionId?: string;
  /**
   * Where a page that fails its validation sends the user, in place of the
   * "Page not found" error: a dashboard path, such as the list a detail page
   * opened without its `?id` belongs to. The history entry is replaced, so
   * Back does not return to the invalid URL, and a server render answers a
   * redirect. It may name the page URL with `{{params.X}}` and `{{query.X}}`
   * tokens; a query pair whose token has no value is left out. A path leading
   * back to the page itself is ignored.
   */
  redirectTo?: string;
}

/**
 * How an entry opens to every signed-in user without a role grant (see
 * `MenuOptions.memberAccess`): `true` for the entry and the pages declared
 * directly under it, `"self"` for the entry alone.
 */
export type MemberAccess = boolean | "self";

/**
 * Options of a page or a category: its menu entry, its URL and who reaches it.
 * `Category` and `PageController` throw without a `category` or a `module`.
 */
export interface MenuOptions {
  /**
   * Label in the menu and the breadcrumb, and title of the entry's permission.
   * Accepts a `$` i18n key.
   */
  displayName: string;
  /**
   * The entry this one is filed under: a category, or the controller of a page.
   * With `module`, it must sit under that module's root, else the declaration
   * throws.
   */
  category?: CategoryInfo | ControllerClass;
  /**
   * Id of a module `RegisterModule` already registered; an unknown one throws.
   * Without a `category`, the entry goes under the module's default category,
   * or under its root when it declares none. An entry of a module cannot sit
   * under the settings root.
   */
  module?: string;
  /**
   * URL segment, added to the parent's path. Defaults to `id`. `"/"` adds no
   * segment, and a `:name` segment is a route parameter.
   */
  urlSlug?: string;
  /** What the page holds; a listed page without one is warned about. */
  description?: string;
  /**
   * Rank among siblings, lowest first; `0` when absent. Equal ranks sort by
   * `displayName`, then by `id`.
   */
  order?: number;
  /** Icon name (`i-ph-gauge`), also given to the entry's permission. */
  icon?: string;
  /**
   * Keeps the entry out of the menu, along with everything declared under it.
   * Its URL still opens.
   */
  hidden?: boolean;
  /**
   * A permission replaces the fields it sets on the derived one, its `id`
   * included. An `Action` ties the entry to that action's permission, and the
   * entry registers none of its own.
   */
  permission?: Partial<Permission> | Action;
  /**
   * Serves the page to anyone, signed in or not, with all its components and
   * without running their filters. The routes that the page class declares get
   * no guard, on a page of a module too. A page inherits it from the category it
   * is filed under, not from one further up.
   */
  publicAccess?: boolean;
  /**
   * Serves the page to any signed-in user, with all its components and without
   * running their filters. Neither the page nor its components register a
   * permission, but the routes of a table view still check one: they answer 403
   * to the members, whose roles cannot be granted it in the roles editor. A page
   * inherits it from the category it is filed under, not from one further up.
   */
  authOnly?: boolean;
  /**
   * Every signed-in user reaches the entry, its components and their actions
   * without a role grant: their permissions are registered as
   * `defaultGranted`, so they never wait on a role and the role editor does not
   * list them. Guards, menus and table views keep checking them as usual — only
   * the grant is implied. Unlike `authOnly`, the tenant access gate still
   * applies and the permission ids still exist. The membership is not checked: a
   * user removed from the tenant opens the entry until their access token
   * expires.
   *
   * `true` is inherited by the pages declared directly under the entry, not by
   * a category under it, which declares its own. `"self"` opens the entry
   * alone: what is declared under it keeps needing its own grant. The settings
   * root is `"self"`, so every member opens the settings overview while the
   * workspace pages under it stay gated.
   * Meant for personal surfaces every member owns: their profile, security,
   * notifications and preferences.
   */
  memberAccess?: MemberAccess;
  /**
   * Read on the first-level entries of the main menu and of a module's own.
   * `RootCategory` defaults it to `"label"`.
   */
  type?: MenuItemType;
  validation?: PageValidation;
  /**
   * Id of the {@link PageSetupFunction} the frontend runs when the page mounts.
   * An id no function is registered under logs a console warning.
   */
  setupId?: string;
  /**
   * Registers no permission for the page's components and their actions.
   * Whoever opens the page gets all its components, whose filters do not run.
   * The routes of a table view still check a permission, which the roles editor
   * does not list: they answer 403 to the members.
   */
  noComponentPermissions?: boolean;
  /**
   * Only platform owners reach the entry, as on a module page: no role can be
   * granted it or its blocks, Roles does not list them, anyone else gets 403.
   * Inherited under a category; wins over `publicAccess`, `authOnly` and
   * `memberAccess`.
   */
  ownerOnly?: boolean;
  /**
   * Query parameters carried by the entry's menu link, so a single page with
   * `validation.requiredQueryParams` can serve many entries
   * (e.g. `/project?project=<id>`).
   */
  query?: MenuItemQuery;
  variant?: MenuItemVariant;
  /**
   * Status dot, trailing on a leaf entry and on the leading icon of an entry
   * with children, which needs an `icon` to show it.
   */
  status?: MenuItemStatus;
  /**
   * Short count or label rendered at the end of the menu entry (`3`, `new`).
   * Takes the trailing slot, so a leaf entry shows either a badge or a
   * status dot — the badge wins. It also wins over the counts components
   * publish with `navBadge`.
   */
  badge?: string;
  /** Draws a first-level entry in the sidebar footer, above "Modules". */
  placement?: "footer";
  /**
   * Default layout of the entry and of every page and sub-category declared
   * under it that sets none of its own (`Category("billing", { category,
   * layout: SettingsLayout() })`). The nearest declaring ancestor wins; a
   * page's own layout argument always overrides it, and a page with neither
   * gets `DefaultLayout()`.
   */
  layout?: ComponentInfo;
  /**
   * Keep the page reachable while a tenant access gate denies the tenant, the
   * page-level mirror of the `bypassTenantAccessGate` guard option. Covers page
   * visibility, menu visibility and the page's own layout route. Permission
   * checks still apply normally — unlike `authOnly`, which drops them entirely.
   *
   * Inherited by the pages of a flagged category. The data routes feeding the
   * page are not covered: a data API is not owned by a single page, so it opts
   * out explicitly through its own guard's `bypassTenantAccessGate` option.
   *
   * Reserved for recovery surfaces (billing, payment portal) a blocked tenant
   * must still reach.
   */
  bypassTenantAccessGate?: boolean;
  /**
   * Gives the page a Direct / Pause state over the realtime of its blocks
   * (see {@link PageLiveOptions}). A page without it refetches on every
   * event, as before. Read on pages only: a category ignores it.
   *
   * ```ts
   * export class RequestLogs extends PageController("logs", {
   *   displayName: "Request logs",
   *   module: "api",
   *   live: { maxRate: 5 },
   * }) {
   *   static liveToggle = LiveToggle();
   *   static table = TableView.fromSource({ ..., realtimeTopic: "api:requests", liveHold: { whileOnScreen: true } });
   * }
   * ```
   */
  live?: PageLiveOptions;
  /**
   * The page this one is a detail of, named by its controller: the
   * breadcrumb shows it before this page, so a hidden detail page
   * (`/operations/project/:id`) reads "Operations / Projects / <record>" and
   * leads back to its list. Its route parameters are filled from this page's
   * own when they share a name. Read on pages only: a category ignores it.
   *
   * ```ts
   * export class ProjectPage extends PageController("project", {
   *   displayName: "Project",
   *   category: operationsCategory,
   *   urlSlug: "project/:id",
   *   hidden: true,
   *   parent: ProjectsPage,
   * }) {}
   * ```
   */
  parent?: ControllerClass;
}

/**
 * A category as `Category`, `RootCategory` and `RegisterModule` return it: its
 * options, with its place in the menu and in the URLs resolved.
 */
export interface CategoryInfo extends Omit<MenuOptions, "category" | "parent"> {
  /** Id among its siblings, the last segment of `fullId`. */
  id: string;
  /**
   * The ids from the root down, joined by dots (`pages.crm.contacts`). It is
   * also the entry's permission id, unless `permission` sets another.
   */
  fullId: string;
  /**
   * URL path from the root, made of each entry's `urlSlug` (`/crm/contacts`).
   * Its `:name` segments are kept as declared.
   */
  fullSlug: string;
  /** The parent, resolved from the options; undefined on a root entry. */
  category: CategoryInfo | ControllerClass | undefined;
  /**
   * Set on a module's root and on the modules catalog. Only platform owners
   * reach what is declared under it.
   */
  isModuleRoot?: boolean;
  /**
   * Whether the category adds no segment of its own to the URL, because its
   * `fullSlug` is its parent's — what `urlSlug: "/"` produces. Such a category
   * is a section heading, not a route: it cannot be addressed on its own, and
   * any number of them may sit under one parent.
   *
   * Derived at declaration time, never declared: `MenuOptions` has no matching
   * field, and passing one would be ignored.
   */
  urlTransparent?: boolean;
}

/**
 * A page as it registers: its options, with its place and the access options
 * it inherits from its category resolved.
 */
export interface PageInfo extends CategoryInfo {
  /**
   * Backend path that serves the page's layout: `/dms/pages`, then `fullSlug`,
   * then `/pagelayout`.
   */
  layoutUrl: string;
  /** Full slug of the page declared as `parent`, resolved at registration. */
  parentSlug?: string;
}

/**
 * One component a page extension contributes to its target page. `key` is the
 * static field name it was declared under, and also the last segment of its
 * permission id on the target page.
 */
export interface PageExtensionComponent {
  key: string;
  component: Component;
  /** `end` when the component declares no `before` or `after`. */
  side: PlacementSide;
  /**
   * The anchor split at its dots, as `["content", "tasks"]`. Absent when `side`
   * is `end`.
   */
  anchorPath?: readonly string[];
  /**
   * Rank among the components placed at one spot, lowest first; `0` when the
   * component sets none.
   */
  order: number;
}

/**
 * Everything one `@RegisterPageExtension` class contributes to one target page.
 * The object itself is the registration handle: it is what gets unregistered
 * when the extending module stops.
 */
export interface PageExtensionInfo {
  /**
   * Name of the decorated class. It orders the components of several extensions
   * at one spot when their `order` is equal, and names the extension in logs.
   */
  extensionName: string;
  /** `fullId` of the extended page, which may not be registered yet. */
  targetFullId: string;
  /** In the order the class declares them. */
  components: PageExtensionComponent[];
}

/** What a page draws, as the DMS serves it to one caller. */
export interface PageLayout<T = unknown> {
  /**
   * The page's components, top to bottom, each under the name of the static
   * field that declares it. An extension's components are among them.
   */
  components: Record<string, ComponentInfoSerialized<T>>;
  /** The frame around the components, such as the one of `DefaultLayout()`. */
  layout?: ComponentInfo<T>;
  /**
   * Set when the page declares components and the caller may see none of
   * them, so the browser can say so rather than draw a blank page. A page
   * declaring no component at all never carries it.
   */
  allComponentsHidden?: true;
}

/** What a page layout is asked for: its caller, and the page URL it is drawn at. */
export interface PageLayoutRequest {
  /** Undefined for an unauthenticated request, which holds no permission. */
  user: User | undefined;
  /** Model of `tenantId`, where the roles of `user` are read. */
  memberModel: TenantMemberModel;
  /** Model of `tenantId`, where the permissions of those roles are read. */
  roleModel: RoleModel;
  tenantId: string;
  /** The query of the page URL, handed to header-button availability. */
  query?: Readonly<Record<string, string>>;
  /** The route parameters (`:id`) of the page URL, handed along with it. */
  params?: Readonly<Record<string, string>>;
  /**
   * What the permission resolvers are told about this read: `preview` when
   * the layout is served for a role previewed by `user`.
   */
  resolverContext?: PermissionsResolverContext;
}

/**
 * Builds a page's layout for one caller. It leaves out the components the
 * caller has no permission for and runs the filter of each one it keeps. A page
 * with `publicAccess`, `authOnly` or `noComponentPermissions` skips both and
 * serves every component.
 *
 * It does not check that the caller may open the page. It throws a 403 while a
 * tenant access gate refuses a signed-in caller, unless the page declares
 * `bypassTenantAccessGate`, `publicAccess` or `authOnly`.
 */
export type PageLayoutHandler = (
  request: PageLayoutRequest,
) => Promise<PageLayout>;
