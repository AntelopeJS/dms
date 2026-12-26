import type { RequestContext } from "@antelopejs/interface-api";
import {
  bindVerifiedRequestPrincipal,
  unauthorized,
} from "./internal/request-authenticators";
import { isString } from "../utils/internal/type-check";

/**
 * The caller of a credential that stands for no `User`: a machine token, a
 * deploy key, a development environment.
 */
export interface VerifiedRequestIdentity {
  /**
   * The caller the credential stands for, in a form no `User._id` takes
   * (`environment:<id>`). The DMS compares it with the identity the request
   * already carries. The audit trail records the writes of the request under
   * it, as the id and the name of a `system` actor.
   */
  id: string;
  /** The tenant the credential was issued for, read from the credential's stored record. */
  tenantId: string;
}

/**
 * Bind the identity of a credential you verified yourself to the request, for
 * a credential that stands for no `User`. `getRequestTenantId` then answers
 * `identity.tenantId` for this request, as it does after a DMS auth decorator.
 *
 * Call it once the credential in the request's `Authorization` header has
 * passed every check that makes it valid: its secret or signature, its expiry
 * and its revocation. Take both fields from the stored record of that
 * credential, never from a claim, a header or a body the caller sent.
 *
 * It grants nothing. No membership, permission or tenant access gate is
 * checked: the guard that calls it keeps those checks. A credential that
 * stands for a `User` goes through a `RequestAuthenticator` instead
 * (`authenticateTenantRequest`, `AuthTenantMember`, `AuthTenantOwner`), which
 * reloads the user and checks its membership.
 *
 * A provider resolved alongside the guard (`TenantScopedModel`,
 * `resolveRequestTenantId`) does not wait for this call. A request such a
 * provider already read as anonymous refuses the identity, so read the tenant
 * in the handler with `getRequestTenantId`.
 *
 * @param ctx The request context the guard's provider receives
 * @param identity The caller and the tenant of the verified credential
 * @throws HTTPResult 401 when `identity` has no id or no tenant, when the
 * request already carries another identity or tenant, a failed authentication
 * or an anonymous read, or when its `Authorization` header changed since
 */
export function bindVerifiedRequestIdentity(
  ctx: RequestContext,
  identity: VerifiedRequestIdentity,
): void {
  if (
    !isString(identity.id) ||
    !identity.id ||
    !isString(identity.tenantId) ||
    !identity.tenantId
  ) {
    throw unauthorized();
  }
  bindVerifiedRequestPrincipal(ctx, {
    userId: identity.id,
    tenantId: identity.tenantId,
  });
}
