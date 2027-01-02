import {
  pagesBySlug,
  resolvePagePermissionId,
  WILDCARD_PERMISSION,
} from "../../../utils";
import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel, RoleModel } from "@antelopejs/interface-dms/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import {
  GrantsEveryPermission,
  HasPermission,
} from "@antelopejs/interface-dms/permissions";
import { CheckTenantAccess } from "@antelopejs/interface-dms/tenant-access";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import { gateAllowsSurface } from "@antelopejs/interface-dms/internal/tenant-access";
import { isOwnerOnly } from "@antelopejs/interface-dms/page";
import {
  categoriesByFullId,
  ERROR_UNAUTHORIZED,
  HTTP_FORBIDDEN,
} from "./state";
import type {
  RequestAccessContext,
  AccessContext,
  NavigationEntry,
} from "./types";

const HTTP_UNAUTHORIZED = 401;
const ERROR_UNAUTHENTICATED = "$dms.refusals.auth.authentication_required";

export function redactPresentation<T extends NavigationEntry>(entry: T): T {
  return {
    ...entry,
    displayName: "",
    description: undefined,
    icon: undefined,
    permission: undefined,
  };
}

export function collectSurfaceBypassFlags(): Map<string, boolean> {
  const flags = new Map<string, boolean>();
  const entries = [
    ...Object.values(categoriesByFullId),
    ...Object.values(pagesBySlug),
  ];
  for (const entry of entries) {
    const id = resolvePagePermissionId(entry.permission, entry.fullId);
    const bypassed = entry.bypassTenantAccessGate === true;
    flags.set(id, (flags.get(id) ?? true) && bypassed);
  }
  return flags;
}

export function isBypassedPermission(
  permissionId: string,
  surfaces: Map<string, boolean>,
): boolean {
  let current = permissionId;
  for (;;) {
    const bypassed = surfaces.get(current);
    if (bypassed !== undefined) return bypassed;
    const separatorIndex = current.lastIndexOf(".");
    if (separatorIndex <= 0) return false;
    current = current.slice(0, separatorIndex);
  }
}

/**
 * Client permissions for bypass surfaces and their components while a tenant
 * gate denies access. Keeps the wildcard only when a bypass surface exists.
 * Server authorization on other routes remains unchanged.
 *
 * @param surfaces Bypass flag of every registered permission id, from
 * `collectSurfaceBypassFlags`.
 */
export function filterPermissionsForBypassedSurfaces(
  permissions: Set<string>,
  surfaces: Map<string, boolean>,
): Set<string> {
  const hasBypassedSurface = [...surfaces.values()].some(Boolean);
  if (!hasBypassedSurface) {
    return new Set();
  }
  if (GrantsEveryPermission(permissions)) {
    return new Set([WILDCARD_PERMISSION]);
  }
  return new Set(
    [...permissions].filter((id) => isBypassedPermission(id, surfaces)),
  );
}

export async function resolveUserPermissions(
  user: User | undefined,
  memberModel: TenantMemberModel,
  roleModel: RoleModel,
  tenantId: string,
): Promise<string[]> {
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return [...context.client.permissions];
}

/**
 * Whether the caller is a platform owner, the same test `modules-listing`
 * applies: a tenant access gate that denies the tenant denies it too.
 */
export async function isPlatformOwner(
  user: User | undefined,
  memberModel: TenantMemberModel,
  roleModel: RoleModel,
  tenantId: string,
): Promise<boolean> {
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return context.gated.isOwner;
}

/** What a controller holds to tell whether its caller is the platform owner. */
export interface PlatformOwnerCheck {
  requestContext: RequestContext;
  roleModel: RoleModel;
  memberModel: TenantMemberModel;
  user: User | undefined;
}

/**
 * Refuses a request that is not the platform owner's: 401 when it carries no
 * session, 403 when its user is not flagged `owner` or the tenant access gate
 * denies them.
 */
export async function assertPlatformOwner(
  request: PlatformOwnerCheck,
): Promise<void> {
  assert(request.user, HTTP_UNAUTHORIZED, ERROR_UNAUTHENTICATED);
  const isOwner = await isPlatformOwner(
    request.user,
    request.memberModel,
    request.roleModel,
    getRequestTenantId(request.requestContext),
  );
  assert(isOwner, HTTP_FORBIDDEN, ERROR_UNAUTHORIZED);
}

/**
 * Refuses a request whose caller does not hold `permissionId` in its tenant,
 * as a page's guard refuses it: 401 when it carries no session, 403 when the
 * caller's roles do not grant it or the tenant access gate denies them. The
 * platform owner holds every permission.
 */
export async function assertPermission(
  request: PlatformOwnerCheck,
  permissionId: string,
): Promise<void> {
  assert(request.user, HTTP_UNAUTHORIZED, ERROR_UNAUTHENTICATED);
  assert(
    await holdsPermission(
      {
        ...request,
        user: request.user,
        tenantId: getRequestTenantId(request.requestContext),
      },
      permissionId,
    ),
    HTTP_FORBIDDEN,
    ERROR_UNAUTHORIZED,
  );
}

/** A member in a tenant, with the models their permissions are read from. */
export interface PermissionHolder {
  user: User;
  tenantId: string;
  roleModel: RoleModel;
  memberModel: TenantMemberModel;
}

/** Whether `holder` holds `permissionId` in their tenant, as {@link assertPermission} decides it. */
export async function holdsPermission(
  { user, tenantId, roleModel, memberModel }: PermissionHolder,
  permissionId: string,
): Promise<boolean> {
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return HasPermission(context.gated.permissions, permissionId);
}

export function buildUngatedAccessContext(
  access: AccessContext,
): RequestAccessContext {
  return {
    gated: access,
    ungated: access,
    client: access,
    gateDenied: false,
    entryAccess: new Map(),
  };
}

/**
 * What the caller may open in the tenant. A signed-in user who is not its
 * member reads it as a visitor does, unless they are a platform owner.
 */
export async function buildAccessContext(
  user: User | undefined,
  memberModel: TenantMemberModel,
  roleModel: RoleModel,
  tenantId: string,
): Promise<RequestAccessContext> {
  const permissions =
    user &&
    (await loadMemberPermissions(user, tenantId, { memberModel, roleModel }));
  if (!permissions) {
    return buildUngatedAccessContext({
      permissions: new Set(),
      isOwner: false,
      isAuthenticated: false,
    });
  }
  const ungated: AccessContext = {
    permissions,
    isOwner: user.owner === true,
    isAuthenticated: true,
  };

  const access = await CheckTenantAccess(user._id, tenantId);
  if (access.allowed) {
    return buildUngatedAccessContext(ungated);
  }
  return buildDeniedAccessContext(ungated);
}

export function buildDeniedAccessContext(
  ungated: AccessContext,
): RequestAccessContext {
  const { isAuthenticated } = ungated;
  const clientPermissions = filterPermissionsForBypassedSurfaces(
    ungated.permissions,
    collectSurfaceBypassFlags(),
  );
  return {
    gated: { permissions: new Set(), isOwner: false, isAuthenticated },
    ungated,
    client: {
      permissions: clientPermissions,
      isOwner: ungated.isOwner && GrantsEveryPermission(clientPermissions),
      isAuthenticated,
    },
    gateDenied: true,
    entryAccess: new Map(),
  };
}

export function selectEntryContext(
  entry: NavigationEntry,
  context: RequestAccessContext,
): AccessContext {
  return entry.bypassTenantAccessGate === true
    ? context.ungated
    : context.gated;
}

export async function computeEntryAccess(
  entry: NavigationEntry,
  context: RequestAccessContext,
): Promise<boolean> {
  const cacheKey = entry.fullId;
  const cached = context.entryAccess.get(cacheKey);
  if (cached) return cached;
  const result = computeEntryAccessUncached(entry, context);
  context.entryAccess.set(cacheKey, result);
  return result;
}

export async function computeEntryAccessUncached(
  entry: NavigationEntry,
  context: RequestAccessContext,
): Promise<boolean> {
  if (!gateAllowsSurface(entry, context.gateDenied)) return false;
  const effective = selectEntryContext(entry, context);
  if (effective.isOwner) return true;
  if (isOwnerOnly(entry)) return false;
  if (entry.authOnly === true) return effective.isAuthenticated;
  if (effective.isAuthenticated) {
    if (context.gateDenied && entry.bypassTenantAccessGate !== true) {
      return entry.publicAccess === true;
    }
    return HasPermission(
      effective.permissions,
      resolvePagePermissionId(entry.permission, entry.fullId),
    );
  }
  return entry.publicAccess === true;
}
