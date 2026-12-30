import type { ControllerClass } from "@antelopejs/interface-api";
import { Action } from "../../component";
import {
  MarkModuleScopedPermission,
  type Permission,
  RegisterPermission,
  UnmarkModuleScopedPermission,
} from "../../permissions";
import { resolveCategoryInfo } from "./category-resolution";
import { Logging } from "@antelopejs/interface-core/logging";
import { fireAndForget } from "../../utils/fire-and-forget";
import {
  acceptsPageExtensions,
  moduleDefaultCategories,
  moduleRootCategories,
  pageExtensionIdentity,
  pageExtensions,
  pageIdentity,
  pageMetadataByFullId,
  syncTargetExtensions,
} from "./registry";
import type {
  CategoryInfo,
  MenuOptions,
  PageExtensionInfo,
  PageInfo,
} from "../types";
import { categoryOwnPermissionId } from "./category-permission";
import { opensToMembers } from "./member-access";
import { internal, isOwnerOnly } from "../categories";

export {
  resolveCategoryInfo,
  resolveInheritedLayout,
} from "./category-resolution";

const ROOT_SLUG = "/";

/**
 * Calculate the full slug for a page or category
 * @param id The unique identifier
 * @param options Menu options containing urlSlug and category
 * @returns The calculated full slug
 *
 * @internal
 */
export function calculateFullSlug(
  id: string,
  options: MenuOptions | RootCategoryOptions,
): string {
  const resolvedCategory = resolveCategoryInfo(options.category);

  const parentSlug = resolvedCategory?.fullSlug || "";
  const urlSlug = options.urlSlug || id;
  let fullSlug = parentSlug ? `${parentSlug}/${urlSlug}` : `/${urlSlug}`;
  fullSlug = fullSlug.replace(/\/+/g, "/");

  if (fullSlug !== "/" && fullSlug.endsWith("/")) {
    fullSlug = fullSlug.slice(0, -1);
  }

  return fullSlug;
}

function isCategoryDescendantOf(
  candidate: CategoryInfo | undefined,
  ancestorFullId: string,
): boolean {
  let current: CategoryInfo | ControllerClass | undefined = candidate;
  while (current) {
    const resolved = resolveCategoryInfo(current);
    if (!resolved) return false;
    if (resolved.fullId === ancestorFullId) return true;
    current = resolved.category;
  }
  return false;
}

function resolveCategoryFromOptions(
  id: string,
  options: MenuOptions,
): CategoryInfo | ControllerClass | undefined {
  if (options.category) {
    if (options.module) {
      validateExplicitCategoryMatchesModule(
        id,
        options.category,
        options.module,
      );
    }
    return options.category;
  }
  if (options.module) {
    const moduleRoot = moduleRootCategories.get(options.module);
    if (!moduleRoot) {
      throw new Error(
        `"${id}" references unknown module "${options.module}". Make sure RegisterModule was called before registration.`,
      );
    }
    return moduleDefaultCategories.get(options.module) ?? moduleRoot;
  }
  return undefined;
}

function validateExplicitCategoryMatchesModule(
  id: string,
  category: CategoryInfo | ControllerClass,
  moduleId: string,
): void {
  const moduleRoot = moduleRootCategories.get(moduleId);
  if (!moduleRoot) {
    throw new Error(
      `Page "${id}" references unknown module "${moduleId}". Make sure RegisterModule was called before page registration.`,
    );
  }
  const resolved = resolveCategoryInfo(category);
  if (!isCategoryDescendantOf(resolved, moduleRoot.fullId)) {
    throw new Error(
      `Page "${id}" declares module "${moduleId}" but its explicit category is not a descendant of that module's root.`,
    );
  }
}

const SETTINGS_ROOT_FULL_ID = "settings";

/** @internal */
export function validateNotInsideSettings(
  moduleId: string | undefined,
  resolved: CategoryInfo | undefined,
): void {
  if (!moduleId || !resolved) return;
  if (isCategoryDescendantOf(resolved, SETTINGS_ROOT_FULL_ID)) {
    throw new Error(
      `Pages of module "${moduleId}" cannot use the settings category — declare a settings page inside your module instead.`,
    );
  }
}

/** @internal */
export function createCategoryFunction(
  id: string,
  options: MenuOptions | RootCategoryOptions,
): CategoryInfo {
  const hasModuleField = "module" in options && options.module !== undefined;
  const effectiveOptions = hasModuleField
    ? applyModuleResolution(id, options)
    : options;

  const category = effectiveOptions.category;
  const resolvedCategory = resolveCategoryInfo(category);

  if (hasModuleField) {
    validateNotInsideSettings(effectiveOptions.module, resolvedCategory);
  }

  const parentFullId = resolvedCategory?.fullId || "";
  const fullId = parentFullId ? `${parentFullId}.${id}` : id;

  const fullSlug = calculateFullSlug(id, effectiveOptions);

  const categoryInfo: CategoryInfo = {
    ...effectiveOptions,
    category: resolvedCategory,
    id,
    fullId,
    fullSlug,
    urlTransparent: fullSlug === (resolvedCategory?.fullSlug || ROOT_SLUG),
    hidden: effectiveOptions.hidden || resolvedCategory?.hidden,
    bypassTenantAccessGate:
      effectiveOptions.bypassTenantAccessGate ||
      resolvedCategory?.bypassTenantAccessGate,
    ownerOnly: effectiveOptions.ownerOnly || resolvedCategory?.ownerOnly,
  };

  internal.RegisterCategory.register(categoryInfo);
  const categoryPermission: Permission = {
    id: categoryInfo.fullId,
    title: categoryInfo.displayName,
    icon: categoryInfo.icon,
    defaultGranted:
      categoryInfo.publicAccess || opensToMembers(categoryInfo.memberAccess),
    ...ownPermission(categoryInfo.permission),
  };
  const ownPermissionId = categoryOwnPermissionId(categoryInfo);
  if (isOwnerOnly(categoryInfo)) {
    MarkModuleScopedPermission(ownPermissionId);
    return categoryInfo;
  }
  UnmarkModuleScopedPermission(ownPermissionId);
  if (!(categoryInfo.permission instanceof Action)) {
    RegisterPermission(categoryPermission.id, categoryPermission);
  }

  return categoryInfo;
}

/** @internal */
export function ownPermission(
  permission: CategoryInfo["permission"],
): Partial<Permission> | undefined {
  return permission instanceof Action ? undefined : permission;
}

/** @internal */
export function applyModuleResolution(
  id: string,
  options: MenuOptions,
): MenuOptions {
  const resolvedReference = resolveCategoryFromOptions(id, options);
  return { ...options, category: resolvedReference };
}

/** @internal */
export function clearModuleResolution(id: string): void {
  moduleRootCategories.delete(id);
  moduleDefaultCategories.delete(id);
}

/** @internal */
export function applyPageExtension(info: PageExtensionInfo): void {
  const registered = pageExtensions.get(info.targetFullId) ?? [];
  registered.push(info);
  pageExtensions.set(info.targetFullId, registered);
  if (!acceptsPageExtensions(info.targetFullId)) {
    Logging.Info(
      `[dms] page extension "${info.extensionName}" is waiting for page "${info.targetFullId}" to finish registering`,
    );
  }
  fireAndForget(
    syncTargetExtensions(info.targetFullId),
    `page extension "${info.extensionName}"`,
  );
}

/** @internal */
export function revokePageExtension(info: PageExtensionInfo): void {
  const registered = pageExtensions.get(info.targetFullId);
  if (!registered) return;
  const remaining = registered.filter(
    (entry) => !pageExtensionIdentity.isSame(entry, info),
  );
  if (remaining.length === 0) {
    pageExtensions.delete(info.targetFullId);
  } else {
    pageExtensions.set(info.targetFullId, remaining);
  }
  fireAndForget(
    syncTargetExtensions(info.targetFullId),
    `page extension "${info.extensionName}" teardown`,
  );
}

/**
 * Take down the metadata registered for a page.
 *
 * `expected` names the registration being unwound. A hot reload registers
 * the replacement before the old one unregisters, so without it the departing
 * page would tear down the live one's metadata, layout handler and
 * permissions.
 *
 * @internal
 */
export function clearPageMetadata(fullId: string, expected?: PageInfo): void {
  const metadata = pageMetadataByFullId.get(fullId);
  if (!metadata) return;
  if (expected && !pageIdentity.isSame(metadata.pageInfo, expected)) return;
  metadata.Dispose();
}

/** @internal */
export interface RootCategoryOptions extends Omit<MenuOptions, "category"> {
  category?: CategoryInfo | ControllerClass;
  isModuleRoot?: boolean;
}
