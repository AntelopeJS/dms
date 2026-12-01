import { HTTPResult } from "@antelopejs/interface-api";
import {
  InterfaceFunction,
  RegisteringProxy,
} from "@antelopejs/interface-core";
import { stampRegistrationOwner } from "./internal/registration-owner";

const HTTP_FORBIDDEN_STATUS = 403;

export type TenantAccessResult =
  | { allowed: true }
  | { allowed: false; code: string };

export type TenantAccessGateFn = (
  userId: string | undefined,
  tenantId: string,
) => Promise<TenantAccessResult> | TenantAccessResult;

export interface TenantAccessGateInfo {
  id: string;
  gate: TenantAccessGateFn;
  order: number;
}

/**
 * @internal
 */
export namespace internal {
  export const RegisterTenantAccessGate = new RegisteringProxy<
    (info: TenantAccessGateInfo) => void
  >();
}

/**
 * Register a tenant access gate: a tenant-level, binary access check applied
 * at every tenant authorization surface (permission guards, tenant member /
 * owner guards, table-view data routes, page and menu visibility, realtime
 * page access). Use it to deny a tenant access to the product entirely, e.g.
 * when its subscription is suspended.
 *
 * This is deliberately NOT part of the permissions pipeline: gates also block
 * surfaces that permissions cannot express (defaultGranted permissions,
 * membership-only guards). For granular permission shaping, use
 * `RegisterPermissionsResolver` from `dms/permissions-resolver`.
 *
 * Semantics:
 * - Gates run in ascending `order` (ties in registration order); the first
 *   denial wins and its `code` is returned to the client as the 403 body.
 * - A gate that throws fails the request (fail-closed).
 * - The registration is automatically removed when the registering module is
 *   unloaded.
 * - Call during your module's `construct()` so the gate is active before the
 *   API starts serving requests.
 *
 * Routes that must stay reachable for a denied tenant (billing, recovery)
 * opt out explicitly with the `bypassTenantAccessGate` option of
 * `AuthTenantMember` / `AuthTenantOwner`, or of `TableViewOptions` for
 * table-view data routes.
 */
export function RegisterTenantAccessGate(info: TenantAccessGateInfo): void {
  stampRegistrationOwner(info);
  internal.RegisterTenantAccessGate.register(info);
}

/**
 * Run the registered gates for the given user and tenant. Returns the first
 * denial, or `{ allowed: true }` when every gate passes. `userId` is
 * undefined for unauthenticated requests.
 */
export const CheckTenantAccess =
  InterfaceFunction<
    (
      userId: string | undefined,
      tenantId: string,
    ) => Promise<TenantAccessResult>
  >();

/** One denying gate, identified independently of its user-facing error code. */
export interface TenantAccessDenial {
  gateId: string;
  code: string;
}

/**
 * Server-side evaluation of every registered gate, in gate order. Returns all
 * denials (empty when allowed); any exception rejects the whole evaluation.
 * Unlike CheckTenantAccess, an early denial does not hide later blockers.
 * This is an observation, not an authorization receipt or an atomic snapshot
 * of external state. Callers must preserve other holds and revalidate their
 * operation's authorization before effects. Never infer ownership from code.
 * Does not change the first-denial response of user-facing access checks.
 */
export const EvaluateTenantAccess =
  InterfaceFunction<
    (
      userId: string | undefined,
      tenantId: string,
    ) => Promise<TenantAccessDenial[]>
  >();

/**
 * Assert that the tenant is accessible; throws a 403 whose body is the
 * denying gate's `code` (a machine-readable i18n key) otherwise.
 */
export async function AssertTenantAccess(
  userId: string | undefined,
  tenantId: string,
): Promise<void> {
  const result = await CheckTenantAccess(userId, tenantId);
  if (!result.allowed) {
    throw new HTTPResult(HTTP_FORBIDDEN_STATUS, result.code);
  }
}
