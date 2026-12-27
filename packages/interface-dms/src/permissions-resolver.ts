import {
  InterfaceFunction,
  RegisteringProxy,
} from "@antelopejs/interface-core";
import { RegistrationIdentity } from "./internal/registration-identity";

/**
 * A role preview a resolver call computes the set for (Settings › Roles ›
 * Preview as role), instead of a real member's.
 */
export interface PermissionsResolverPreview {
  /** The previewed role's permissions, before any resolver reshaped them. */
  rolePermissions: ReadonlySet<string>;
}

/** What a resolver call is for, besides the user and the tenant. */
export interface PermissionsResolverContext {
  /**
   * Set when the call previews a role. `userId` is then the viewer's, but the
   * set is the previewed role's: a resolver keyed on the user (an owner
   * handed more, a screen kept for owners) must shape it as for an ordinary
   * member holding only that role, never from the viewer's own standing.
   */
  preview?: PermissionsResolverPreview;
}

/**
 * Reshape a user's permission set for a tenant. `context` says what the set is
 * computed for: always passed, `{}` for a real member.
 */
export type PermissionsResolverFn = (
  userId: string,
  tenantId: string,
  currentPermissions: Set<string>,
  context: PermissionsResolverContext,
) => Promise<Set<string>> | Set<string>;

/** What {@link RegisterPermissionsResolver} takes. */
export interface PermissionsResolverInfo {
  /** Registering an id again replaces the earlier resolver. */
  id: string;
  resolver: PermissionsResolverFn;
  /**
   * Resolvers run from the lowest to the highest, ties in registration order.
   * Each one receives the set the previous one returned.
   */
  order: number;
}

/** @internal */
export namespace internal {
  export const RegisterPermissionsResolver = new RegisteringProxy<
    (info: PermissionsResolverInfo) => void
  >();

  /** Tells the resolver a module unloads from the one that replaced it under its id. */
  export const resolverIdentity =
    new RegistrationIdentity<PermissionsResolverInfo>("permissions-resolver");
}

/**
 * Register a permissions resolver that transforms a user's base permission
 * set into their effective permission set.
 *
 * Semantics:
 * - Resolvers run in ascending `order`; resolvers with the same `order` run
 *   in registration order (i.e. module load order).
 * - A resolver that throws aborts the permission computation and fails the
 *   request (fail-closed); it is never silently skipped.
 * - The registration is automatically removed when the registering module is
 *   unloaded. No call removes it earlier.
 * - A resolver cannot take away a `defaultGranted` permission, which
 *   `HasPermission` grants whatever the set holds. Nor can it take away the
 *   permissions to use the AI and to hide fields from it, which the DMS gives
 *   the owners of a tenant after every other resolver.
 * - Call during your module's `construct()` so the resolver is active before
 *   the API starts serving requests.
 *
 * Resolvers are for granular permission shaping (e.g. intersecting with a
 * subscription plan). To deny a tenant access to the product entirely, use
 * `RegisterTenantAccessGate` from `dms/tenant-access` instead.
 */
export function RegisterPermissionsResolver(
  info: PermissionsResolverInfo,
): void {
  internal.resolverIdentity.stamp(info);
  internal.RegisterPermissionsResolver.register(info);
}

/**
 * Run the registered resolvers over a base permission set and return the
 * effective set. Prefer `GetEffectiveUserPermissions` from `dms/permissions`,
 * which composes the base set computation with this pipeline. `context` is
 * handed to every resolver as is.
 */
export const ApplyPermissionsResolvers =
  InterfaceFunction<
    (
      userId: string,
      tenantId: string,
      basePermissions: Set<string>,
      context: PermissionsResolverContext,
    ) => Promise<Set<string>>
  >();
