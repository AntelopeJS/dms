import {
  InterfaceFunction,
  RegisteringProxy,
} from "@antelopejs/interface-core";
import type { Role, RoleModel } from "./db";
import { permissionIdAncestors } from "./internal/permission-ids";
import {
  ApplyPermissionsResolvers,
  type PermissionsResolverContext,
} from "./permissions-resolver";

/** What {@link RegisterPermission} takes. */
export interface Permission {
  /**
   * Dot-separated. For a page or one of its components, the page's `fullId`,
   * each component id down to it, then the action id. A grant counts for
   * nothing without the registered ids above it (`pages` for `pages.sales`).
   */
  id: string;
  /** Label in the roles editor. Accepts an i18n key. */
  title: string;
  /**
   * Shown on the cards of the roles editor's areas, `i-ph-squares-four` without
   * one.
   */
  icon?: string;
  /** Shown on the same cards as `icon`. Accepts an i18n key. */
  description?: string;
  /**
   * Permission ids this one needs to be of any use. The roles editor grants
   * them with it, and a role is saved with them and the ids they sit under.
   * Revoking one of them there revokes this one too. An id that nothing
   * registered counts as held.
   */
  dependencies?: string[];
  /**
   * Whether every caller holds the permission without a role. The roles editor
   * then hides it, and no permissions resolver can take it away.
   */
  defaultGranted?: boolean;
}

/**
 * One level of the registered permissions, keyed by the next dot-separated
 * segment of their ids. `data` is absent on a level that only holds children.
 */
export type PermissionTree = {
  data?: Permission;
  children: Record<string, PermissionTree>;
};

/**
 * @internal
 */
export namespace internal {
  export const RegisterPermission = new RegisteringProxy<
    (id: string, permission: Permission) => void
  >();
}

/**
 * Adds a permission to the grantable tree, for a capability that has no page or
 * component behind it: those register their own. Pass the same value as `id`
 * and `permission.id`, since lookups read the first and the tree the second.
 * No guard takes an id: check the permission with {@link HasPermission}.
 */
export const RegisterPermission = (id: string, permission: Permission) => {
  internal.RegisterPermission.register(id, permission);
};

/**
 * Drop a permission from the grantable tree. Used when a registration is undone
 * while the process keeps running — a page extension whose module stopped. A
 * permission left registered stays offered in the roles editor.
 */
export const UnregisterPermission = (id: string) => {
  internal.RegisterPermission.unregister(id);
};

const moduleScopedPermissionIds = new Set<string>();

/**
 * Makes `id`, and every id under it, refused to everyone but the holders of
 * `*`, whatever their roles grant. Pages and categories inside a module or
 * declared `ownerOnly` are marked when they register, so call it only for ids
 * built another way.
 */
export function MarkModuleScopedPermission(id: string): void {
  moduleScopedPermissionIds.add(id);
}

/** Removes the mark of this exact id. A mark on an id above it still counts. */
export function UnmarkModuleScopedPermission(id: string): void {
  moduleScopedPermissionIds.delete(id);
}

/** Whether `id`, or an id it sits under, is marked as module-scoped. */
export function IsModuleScopedPermission(id: string): boolean {
  return [id, ...permissionIdAncestors(id)].some((candidate) =>
    moduleScopedPermissionIds.has(candidate),
  );
}
/** Resolves to `undefined` for an id that nothing registered. */
export const GetPermission =
  InterfaceFunction<(id: string) => Permission | undefined>();
/** Every registered permission, keyed by the first segment of its id. */
export const GetPermissions =
  InterfaceFunction<() => Record<string, PermissionTree>>();

/**
 * Compute the user's BASE permission set from role grants (or `*` for
 * platform owners). Only `user.owner` yields `*`: a role that stores `*` grants
 * nothing through it. This set does not account for registered permissions
 * resolvers (e.g. plan gating): authorization surfaces must use
 * {@link GetEffectiveUserPermissions} instead so that every surface (guards,
 * menus, table views, search) agrees on the same effective set.
 */
export async function GetUserPermissions(
  user: { owner?: boolean },
  roleIds: string[],
  roleModel: RoleModel,
): Promise<Set<string>> {
  if (user.owner) {
    return new Set(["*"]);
  }
  if (roleIds.length === 0) {
    return new Set();
  }
  const roles = await roleModel.getBy("_id", ...roleIds);
  return new Set(
    roles
      .flatMap((role: Role) => role.permissions)
      .filter((permissionId) => permissionId !== "*"),
  );
}

/**
 * Compute the user's EFFECTIVE permission set: base permissions from roles,
 * passed through every registered permissions resolver in ascending order.
 * This is the single entry point for authorization surfaces — route guards,
 * page/menu visibility, table-view action checks and search must all use it
 * so the UI and the API agree on what the user can do.
 *
 * Depends on the `dms/permissions-resolver` interface being implemented
 * (`ApplyPermissionsResolvers`): the dms module wires it in `construct()`.
 * In standalone contexts (unit tests, thin consumers) connect it manually
 * with `ImplementInterface`, otherwise the call queues until wired.
 *
 * `context` is handed to the resolvers: `{}` for the user's own set, `preview`
 * when the set is a role previewed by that user.
 */
export async function GetEffectiveUserPermissions(
  user: { _id: string; owner?: boolean },
  tenantId: string,
  roleIds: string[],
  roleModel: RoleModel,
  context: PermissionsResolverContext = {},
): Promise<Set<string>> {
  const basePermissions = await GetUserPermissions(user, roleIds, roleModel);
  return ApplyPermissionsResolvers(
    user._id,
    tenantId,
    basePermissions,
    context,
  );
}

/**
 * Whether `permissions` grants every permission id: it holds the `*` that
 * {@link GetUserPermissions} gives the platform owner, or that a permissions
 * resolver added. A role that stores `*` grants nothing through it. Call it
 * where no single id is at stake, as for an action that declares no permission.
 */
export function GrantsEveryPermission(
  permissions: ReadonlySet<string>,
): boolean {
  return permissions.has("*");
}

/**
 * Whether `permissions` grants `permissionId`: on the `*` wildcard, on a
 * `defaultGranted` permission, or on a direct grant whose ancestors (the ids
 * it sits under) and `dependencies` are held too — a table's delete action
 * grants nothing without its table, its page and its list, its edit nothing
 * without the view that loads the row.
 *
 * An ancestor or a dependency that nothing registered counts as held. A
 * module-scoped id is granted by the `*` wildcard only, even when it is
 * `defaultGranted`.
 *
 * Check the membership first: a `defaultGranted` permission is granted on any
 * set, the empty one of a user outside the tenant included.
 */
export async function HasPermission(
  permissions: Set<string>,
  permissionId: string,
): Promise<boolean> {
  return grantsPermission(permissions, permissionId, new Set());
}

async function grantsPermission(
  permissions: Set<string>,
  permissionId: string,
  checked: Set<string>,
): Promise<boolean> {
  if (GrantsEveryPermission(permissions)) return true;
  if (IsModuleScopedPermission(permissionId)) return false;
  const permission = await GetPermission(permissionId);
  if (permission?.defaultGranted) return true;
  if (!permissions.has(permissionId)) return false;
  checked.add(permissionId);
  return (
    (await holdsAncestors(permissions, permissionId)) &&
    holdsDependencies(permissions, permission, checked)
  );
}

async function holdsAncestors(
  permissions: Set<string>,
  permissionId: string,
): Promise<boolean> {
  for (const ancestorId of permissionIdAncestors(permissionId)) {
    if (permissions.has(ancestorId)) continue;
    const ancestor = await GetPermission(ancestorId);
    if (ancestor && !ancestor.defaultGranted) return false;
  }
  return true;
}

async function holdsDependencies(
  permissions: Set<string>,
  permission: Permission | undefined,
  checked: Set<string>,
): Promise<boolean> {
  for (const dependencyId of permission?.dependencies ?? []) {
    if (checked.has(dependencyId)) continue;
    if (!(await GetPermission(dependencyId))) continue;
    if (!(await grantsPermission(permissions, dependencyId, checked))) {
      return false;
    }
  }
  return true;
}

/** Whether `permissions` grants at least one of `permissionIds`. */
export async function HasAnyPermission(
  permissions: Set<string>,
  permissionIds: string[],
): Promise<boolean> {
  for (const permissionId of permissionIds) {
    if (await HasPermission(permissions, permissionId)) return true;
  }
  return false;
}
