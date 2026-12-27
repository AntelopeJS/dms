import type { User } from "./db";

/** Identity and tenant established together by a verified credential, not authorization. */
export interface RequestPrincipal {
  /** Loaded from the database when the credential was verified, never built from its claims. */
  user: User;
  /** The tenant the credential was issued for. An empty one is refused with a 401. */
  tenantId: string;
}

/**
 * A route-local credential handler. Recognition must include malformed owned credentials.
 *
 * A route takes it through the `authenticators` option of the tenant guards
 * (`authenticateTenantRequest`, `AuthTenantMember`, `AuthTenantOwner`). A token
 * no handler recognizes is read as a DMS access token. A token two handlers
 * recognize is refused with a 401.
 */
export interface RequestAuthenticator {
  /** Claim this credential family without treating its contents as trusted. */
  recognizes(token: string): boolean;
  /** Verify the credential and reload its user; throw on invalid, expired or revoked credentials. */
  authenticate(token: string): Promise<RequestPrincipal>;
}
