import { Controller, type ControllerClass } from "@antelopejs/interface-api";
import {
  EventProxy,
  GetMetadata,
  InterfaceFunction,
} from "@antelopejs/interface-core";
import { MakeClassDecorator } from "@antelopejs/interface-core/decorators";
import { Logging } from "@antelopejs/interface-core/logging";
import { Component, type ComponentInfo, DEFAULT_PLACEMENT } from "../component";
import {
  assertHasCategoryOrModule,
  assertValidLiveOptions,
} from "./internal/controller-options";
import {
  applyModuleResolution,
  calculateFullSlug,
  createCategoryFunction,
  resolveCategoryInfo,
  RootCategory as createRootCategory,
  validateNotInsideSettings,
} from "./internal/categories";
import { internal } from "./categories";
import { PageMetadata } from "./metadata";
import { pageRoutePath } from "./page-routes";
import type {
  CategoryInfo,
  DynamicMenuProviderInfo,
  DynamicMenuResolver,
  MenuOptions,
  PageExtensionComponent,
  PageExtensionInfo,
} from "./types";
import { fireAndForget } from "../utils/fire-and-forget";
import { isControllerClass } from "../utils/internal/controller-class";
import type {
  AddFrontendModuleOptions,
  FrontendModuleMetadata,
} from "./frontend-modules";

export type * from "./frontend-modules";

interface StaticComponentField {
  key: string;
  component: Component;
}

/**
 * Static component fields of a class, in declaration order. Underscore-prefixed
 * fields are skipped, so a class can keep private static state.
 */
function collectStaticComponents(
  cl: import("@antelopejs/interface-core/decorators").Class,
): StaticComponentField[] {
  const fields: StaticComponentField[] = [];
  for (const key of Object.getOwnPropertyNames(cl)) {
    if (key.startsWith("_")) continue;
    const descriptor = Object.getOwnPropertyDescriptor(cl, key);
    const value: unknown = descriptor?.get
      ? descriptor.get.call(cl)
      : descriptor?.value;
    if (value instanceof Component) {
      fields.push({ key, component: value });
    }
  }
  return fields;
}

/**
 * Registers the decorated page class, with every static field that holds a
 * component under the name of that field. A field whose name starts with `_` is
 * skipped, so the class can keep a helper value.
 *
 * Registration goes on after the decorator returns, and a failure is logged.
 *
 * @throws TypeError when the class does not extend `PageController`
 */
export const RegisterPage = MakeClassDecorator((cl) => {
  if (!isControllerClass(cl)) {
    throw new TypeError(
      "@RegisterPage decorates a class that extends PageController",
    );
  }
  const meta = GetMetadata(cl satisfies ControllerClass, PageMetadata);

  for (const { key, component } of collectStaticComponents(cl)) {
    meta.SetComponent(key, component);
  }

  fireAndForget(meta.Register(), "page registration");
});

function buildExtensionComponents(
  extensionClass: import("@antelopejs/interface-core/decorators").Class,
): PageExtensionComponent[] {
  return collectStaticComponents(extensionClass).map(({ key, component }) => {
    const placement = component.placement ?? DEFAULT_PLACEMENT;
    const entry: PageExtensionComponent = {
      key,
      component,
      side: placement.side,
      order: placement.order,
    };
    if (placement.anchor) {
      entry.anchorPath = placement.anchor;
    }
    return entry;
  });
}

/**
 * Inject components into a page owned by another module. The decorated class is
 * not a page: every static component field on it becomes a component of the
 * target page, keyed by its field name, and therefore permissioned as
 * `<target page id>.<field name>` in that page's own permission tree — exactly
 * like a component the page declares itself. A component placed at a nested
 * position takes the path of its siblings. Anchored on `"content.tasks"`, it is
 * `<target page id>.content.<field name>`. A class with no component field logs
 * a warning and injects nothing.
 *
 * The target is named by its page id, never imported: an extending module
 * depends on `@antelopejs/interface-dms` alone, and stays out of the target
 * module's registrations. A page id is the dotted path of its categories
 * followed by its own id — it is also the page's permission id, the one listed
 * in the roles screen and returned by `GetPermissionId(ThePageClass)` inside
 * the owning module. The DMS members page, for instance, is
 * `settings.workspace.members`.
 *
 * Placement is declared on each component with `.before(anchor)` /
 * `.after(anchor)`, where an anchor is a static field name of the target page
 * (`"table"`) or the dotted path to a nested position (`"content.tasks"`).
 * Without one, the component is appended after the page's own components. When
 * several components land at the same spot, `.order(n)` decides, and equal
 * orders fall back to the extension class name then to declaration order —
 * never to module start order.
 *
 * The injection applies as soon as the target page has finished registering —
 * it is held until then whichever module starts first, and stays held, with a
 * warning once the project has started, for a page id no module registers — and
 * is removed when the extending module stops. Anchors and field names are
 * checked against the target page when the injection applies: a field name the
 * page or another extension already uses, or an anchor the page does not
 * declare, is reported and the extension is skipped. What the injected
 * components register, such as permissions and realtime topics, belongs to the
 * extending module.
 *
 * ```ts
 * @RegisterPageExtension("settings.workspace.members")
 * export class SeatQuotaExtension {
 *   static seatQuota = CustomComponent("SeatQuotaBanner")
 *     .meta({ name: "Seat quota" })
 *     .before("table");
 * }
 * ```
 *
 * @param targetPageId Full id of the page to extend.
 * @throws Error when `targetPageId` is empty
 */
export const RegisterPageExtension = MakeClassDecorator(
  (cl, targetPageId: string) => {
    const extensionName = cl.name || "anonymous page extension";
    if (!targetPageId.trim()) {
      throw new Error(
        `Page extension "${extensionName}" must name the page it extends by its full id, for example "settings.workspace.members".`,
      );
    }

    const components = buildExtensionComponents(cl);
    if (components.length === 0) {
      Logging.Warn(
        `[dms] page extension "${extensionName}" declares no component field — nothing is injected into page "${targetPageId}".`,
      );
      return;
    }

    const info: PageExtensionInfo = {
      extensionName,
      targetFullId: targetPageId,
      components,
    };
    internal.RegisterPageExtension.register(info);
  },
);

/**
 * Declares a category of the menu and registers its permission. Pass the result
 * as the `category` of the pages and categories under it.
 *
 * Every member holds that permission when the category declares `publicAccess`
 * or `memberAccess`. No role can be granted the one of a category that sits
 * inside a module or declares `ownerOnly`.
 *
 * @throws Error when the options hold neither `category` nor `module`, when no
 * such `module` is registered, or when `category` sits outside of it
 */
export function Category(id: string, options: MenuOptions): CategoryInfo {
  assertHasCategoryOrModule(id, options, "Category");
  return createCategoryFunction(id, options);
}

/**
 * Builds the class a page extends. `@RegisterPage()` on the page registers it.
 *
 * The class is a `Controller`: a route declared on the page is served under
 * `/dms/pages`, then the page's slug (see `pageRoutePath`), and needs the
 * page's permission. A page declaring `publicAccess` asks for nothing,
 * `authOnly` for a signed-in user, and a module or `ownerOnly` page for a
 * platform owner. A page can declare the `user` the check resolves, and,
 * without `publicAccess` or `authOnly`, `roleModel`, `memberModel` and
 * `tenantId`.
 *
 * @param layout The page's frame, such as `DefaultLayout()`. Without it, the
 * page takes its `layout` option, then the one of its nearest ancestor that
 * declares one, then `DefaultLayout()`
 * @throws Error when the options hold neither `category` nor `module`, when no
 * such `module` is registered, when `category` sits outside of it, or when
 * `live` is invalid
 */
export function PageController(
  id: string,
  options: MenuOptions,
  layout?: ComponentInfo,
) {
  assertHasCategoryOrModule(id, options, "Page");
  assertValidLiveOptions(id, options);
  const resolvedOptions = applyModuleResolution(id, options);
  const resolvedCategory = resolveCategoryInfo(resolvedOptions.category);
  validateNotInsideSettings(resolvedOptions.module, resolvedCategory);

  const fullSlug = calculateFullSlug(id, resolvedOptions);
  const cl = class extends Controller(pageRoutePath(fullSlug)) {};

  const meta = GetMetadata(cl, PageMetadata);
  meta.SetInfo(id, fullSlug, resolvedOptions, layout);

  return cl;
}

/**
 * {@link PageController} for a page at the root of the menu, which needs no
 * `category` or `module`. Other pages and categories can name it as their
 * `category`, as they do `settingsCategory`.
 */
export function RootPageController(
  id: string,
  options: Omit<MenuOptions, "category" | "module"> & {
    isModuleRoot?: boolean;
  },
  layout?: ComponentInfo,
) {
  assertValidLiveOptions(id, options);
  const fullSlug = calculateFullSlug(id, options);
  const cl = class extends Controller(pageRoutePath(fullSlug)) {};

  const meta = GetMetadata(cl, PageMetadata);
  meta.SetInfo(id, fullSlug, options, layout);

  return cl;
}

/**
 * Register a resolver contributing per-request entries under an existing
 * category. The resolver runs during `/sitelayout`, and its entries are grafted
 * onto that request's tree copy only — the global navigation tree is never
 * touched, so one tenant's entries can never reach another's site layout.
 *
 * Dynamic and static children of the category sort together by `order`, then
 * by display name and id — so entries that share a rank keep the same order on
 * every host and across restarts.
 *
 * Entries link to an already registered page, so a single page (typically with
 * `validation.requiredQueryParams`) serves them all. An entry's `permissionId`
 * decides whether it is **listed**, nothing more: the target page receives the
 * entry's `query` like any other caller-supplied input and must authorize the
 * value itself. The menu is a convenience, never a boundary.
 *
 * Providers run concurrently, and one that throws — or does not answer within
 * two seconds — contributes nothing to that request and is reported once: the
 * rest of the menu still resolves, and its entries come back when it does.
 * Call `NotifyMenuChanged()` when the underlying data changes.
 *
 * The registration is bound to the **registering** module, not to the category
 * it targets: a provider whose category is not (or no longer) registered lies
 * dormant and resolves again as soon as the category appears, so module start
 * order and hot reloads need no coordination. It is removed when that module
 * unloads.
 *
 * @param categoryFullId Dot-separated `fullId` of the parent category.
 * @param resolver Called once per site-layout request.
 * @returns Removes this provider, for the rare case a module drops it while
 * staying loaded.
 */
export function RegisterDynamicMenuProvider(
  categoryFullId: string,
  resolver: DynamicMenuResolver,
): () => void {
  const info: DynamicMenuProviderInfo = { categoryFullId, resolver };
  internal.RegisterDynamicMenuProvider.register(info);
  return () => internal.RegisterDynamicMenuProvider.unregister(info);
}

/**
 * Signal that the navigation menu's underlying data changed (e.g. a project was
 * created or deleted), so connected clients resync their site layout.
 *
 * The signal carries no data: it is an invalidation, and each client re-fetches
 * its own `/sitelayout`, which is resolved against its own permissions.
 *
 * Pass the `tenantId` whose data changed so only that tenant's sessions
 * re-fetch; omitting it invalidates the menu for every connected session, which
 * is meant for changes that are not tenant-scoped.
 */
export const NotifyMenuChanged =
  InterfaceFunction<(tenantId?: string) => void>();

const RESERVED_ROOT_CATEGORY_IDS = new Set(["pages", "modules", "settings"]);

/**
 * Create a new top-level category at the root of the sidebar, alongside the
 * built-in Pages / Modules / Settings groups. Use this to register your own
 * top-level navigation group with its own label, icon and order. Pages and
 * nested categories can then target it via `category`.
 *
 * Defaults `type` to `"label"` so the category renders as a section heading.
 *
 * @throws Error when `id` is `pages`, `modules` or `settings`
 */
export function RootCategory(
  id: string,
  options: Omit<MenuOptions, "category" | "module">,
): CategoryInfo {
  if (RESERVED_ROOT_CATEGORY_IDS.has(id)) {
    throw new Error(
      `RootCategory id "${id}" is reserved by the built-in Pages/Modules/Settings groups. Choose a different id.`,
    );
  }
  return createRootCategory(id, {
    ...options,
    type: options.type ?? "label",
  });
}

/**
 * Registers a frontend the module ships. Call it from the module's
 * `construct()`.
 *
 * The frontend reads the project, not this registration. Ship a
 * {@link FrontendModuleFunction} and pass its result here, else the frontend
 * leaves the module out.
 *
 * It rejects when the renderer version is not a version, or when an entry of
 * `authEstablishEndpoints`, `publicEndpoints` or `backendProxies` is malformed.
 */
export const AddFrontendModule =
  InterfaceFunction<(config: AddFrontendModuleOptions) => void>();

/**
 * Returns registered frontend source metadata for server-side module discovery,
 * excluding private options. Sorted by ascending `priority`, then by name.
 */
export const GetFrontendModules =
  InterfaceFunction<() => FrontendModuleMetadata[]>();

/**
 * Fired whenever the list {@link GetFrontendModules} returns changes: a
 * module registered its frontend (or replaced it with a higher priority), or
 * a module was taken down with its frontend. Modules start in parallel, so a
 * module that reads the list in its own `start()` may run before another
 * registers: it registers a handler, reads the list once, and reads it again
 * in the handler.
 *
 * @example
 * FrontendModulesChanged.register(() => void refresh());
 * await refresh(); // reads GetFrontendModules()
 */
export const FrontendModulesChanged = new EventProxy<() => void>(
  "dms.page.FrontendModulesChanged",
);
