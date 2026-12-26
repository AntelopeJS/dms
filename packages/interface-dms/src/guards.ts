import {
  type ControllerClass,
  HTTPResult,
  type RequestContext,
  SetParameterProvider,
} from "@antelopejs/interface-api";
import { CreateJwtAuthDecorator } from "./auth/internal/jwt-auth-decorator";
import { InterfaceFunction } from "@antelopejs/interface-core";
import { MakeParameterAndPropertyDecorator } from "@antelopejs/interface-core/decorators";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { Action, ComponentTargetInput } from "./component";
import { TenantMemberModel } from "./db";
import { AssertTenantAccess } from "./tenant-access";
import { authenticateRequestPrincipal } from "./auth/internal/request-principal";
import { permissionGuards } from "./internal/permission-guards";
import {
  internal as authInternal,
  type RequestAuthenticator,
  type TenantTokenInput,
} from "./auth";
import type { User } from "./auth/db";

const HTTP_FORBIDDEN_STATUS = 403;
const TENANT_OWNER_REQUIRED_MESSAGE = "error.tenant_owner_required";
const TENANT_MEMBER_REQUIRED_MESSAGE = "error.tenant_member_required";

async function getTenantMembership(
  userId: string,
  tenantId: string,
): Promise<{ isTenantOwner: boolean } | undefined> {
  const memberModel = GetModel(TenantMemberModel, tenantId);
  const membership = await memberModel.getByUser(userId);
  return membership ?? undefined;
}

/**
 * @internal
 */
export namespace internal {
  export const AuthUserWithPermissionValidator =
    InterfaceFunction<
      (
        target: ComponentTargetInput | ControllerClass | Action,
        data: TenantTokenInput,
        options?: TenantGuardOptions,
      ) => boolean | User
    >();
}

/**
 * Authentication decorator that validates both user authentication and permission.
 * The DMS refuses to start, naming the guard, when `target` is a page nobody
 * registered, or is `undefined` when the decorator runs, as an import cycle
 * can leave it. A request is refused with 403 while `target` resolves to no
 * permission, as a component no page holds does.
 *
 * It authenticates the user, runs the tenant access gates, then checks the
 * permission in the tenant of the token. A caller without the
 * permission is refused with 403, with the body
 * `{ message: "$dms.refusals.permissions.missing_permission", params: { permissionId } }`.
 * A user who is neither a member of the tenant nor a platform owner is refused
 * with 403 `error.not_a_member`, whatever the permission.
 *
 * Declared on a property of a controller, it guards every route of that
 * controller, whether or not a handler reads the property.
 * @param target The component, child target, or page to check permission for
 * @param options Tenant guard options, e.g. to skip the tenant access gate
 * @returns Authentication decorator
 */
export const AuthUserWithPermission = (
  target: ComponentTargetInput | ControllerClass | Action,
  options?: TenantGuardOptions,
) => {
  const decorator = CreateJwtAuthDecorator({
    authenticator: authInternal.AuthUserAuthenticator,
    validator: (data) =>
      internal.AuthUserWithPermissionValidator(target, data, options),
    applied: (site) => permissionGuards.add({ site, target }),
  });
  return decorator();
};

/**
 * What every guard of this file accepts. The permission and membership checks
 * still run when the gate is skipped.
 */
export interface TenantGuardOptions {
  /**
   * Skip the tenant access gate for this route. Reserved for routes that must
   * stay reachable when a gate denies the tenant (billing status, payment
   * portal, invoices) so a blocked tenant can still regularize its situation.
   */
  bypassTenantAccessGate?: boolean;
}

/** Route-local credential policy; JWT remains the only default credential. */
export interface TenantRequestGuardOptions extends TenantGuardOptions {
  /**
   * Additional credential families accepted by this route before the JWT
   * fallback. The one whose `recognizes(token)` returns `true` authenticates
   * the request. A token that two of them recognize is refused with a 401.
   */
  authenticators?: readonly RequestAuthenticator[];
  /**
   * Require current tenant ownership, not platform ownership.
   * {@link AuthTenantOwner} always sets it.
   */
  requireOwner?: boolean;
}

/**
 * Reauthenticate and authorize current tenant membership (and optionally ownership).
 * Suitable for long-lived requests: credentials, membership and tenant gates are checked
 * on every invocation. Product permissions remain the caller's responsibility.
 */
export async function authenticateTenantRequest(
  ctx: RequestContext,
  options: TenantRequestGuardOptions = {},
): Promise<User> {
  const { user, tenantId } = await authenticateRequestPrincipal(
    ctx,
    options.authenticators,
  );
  const membership = await getTenantMembership(user._id, tenantId);
  if (!membership || (options.requireOwner && !membership.isTenantOwner)) {
    throw new HTTPResult(
      HTTP_FORBIDDEN_STATUS,
      options.requireOwner
        ? TENANT_OWNER_REQUIRED_MESSAGE
        : TENANT_MEMBER_REQUIRED_MESSAGE,
    );
  }
  if (!options.bypassTenantAccessGate) {
    await AssertTenantAccess(user._id, tenantId);
  }
  return user;
}

/**
 * Authentication decorator that requires the authenticated user to be the
 * owner of the credential's tenant (JWT by default, or a route-local authenticator).
 * Throws 401 when no token is provided and 403 when the user is authenticated
 * but is not a tenant owner, or when a tenant access gate denies the tenant
 * (unless `bypassTenantAccessGate` is set).
 *
 * The body of the 403 is `error.tenant_owner_required`, or the `code` of the
 * gate that denies the tenant. Declared on a property of a controller, it
 * guards every route of that controller, whether or not a handler reads the
 * property.
 *
 * A platform owner who does not belong to the tenant is refused too.
 */
export const AuthTenantOwner = MakeParameterAndPropertyDecorator(
  (target, key, index, options?: TenantRequestGuardOptions) => {
    SetParameterProvider(target, key, index, async (ctx: RequestContext) => {
      return authenticateTenantRequest(ctx, { ...options, requireOwner: true });
    });
  },
);

/**
 * Authentication decorator that requires the authenticated user to be a member
 * of the credential's tenant (JWT by default, or a route-local authenticator).
 * Throws 401 when no token is provided and 403 when the user is authenticated
 * but is not a tenant member, or when a tenant access gate denies the tenant
 * (unless `bypassTenantAccessGate` is set).
 *
 * The body of the 403 is `error.tenant_member_required`, or the `code` of the
 * gate that denies the tenant. Declared on a property of a controller, it
 * guards every route of that controller, whether or not a handler reads the
 * property.
 *
 * A platform owner who does not belong to the tenant is refused too.
 */
export const AuthTenantMember = MakeParameterAndPropertyDecorator(
  (target, key, index, options?: TenantRequestGuardOptions) => {
    SetParameterProvider(target, key, index, async (ctx: RequestContext) => {
      return authenticateTenantRequest(ctx, options);
    });
  },
);
