import { getRequestPrincipal } from "@antelopejs/interface-api";
import type { AuditSource } from "../audit-trail";
import { DEFAULT_TENANT_ID } from "../constants";

/**
 * The request principal the DMS binds to a call chain: the member of a
 * request, or the cron or automation step the chain runs for. It resolves who
 * the writes of the chain are attributed to. It is an interface-api
 * `RequestPrincipal` by its shape, so the declarations of this package need
 * no interface-api that exports that type.
 *
 * @internal
 */
export interface AuditPrincipal {
  /** The actor's id, as every request principal names it. */
  readonly id: string;
  readonly auditSource: () => Promise<AuditSource>;
}

/**
 * Whether `principal` carries the audit source of a DMS call chain. A
 * principal another module bound answers false.
 *
 * @internal
 */
export function isAuditPrincipal(
  principal: { readonly id: string } | undefined,
): principal is AuditPrincipal {
  return (
    principal !== undefined &&
    "auditSource" in principal &&
    typeof principal.auditSource === "function"
  );
}

/**
 * The audit principal of the call chain running now, if the chain runs for a
 * member's request, a cron or an automation step.
 *
 * @internal
 */
export function currentAuditPrincipal(): AuditPrincipal | undefined {
  const principal = getRequestPrincipal();
  return isAuditPrincipal(principal) ? principal : undefined;
}

/**
 * A principal named `id` whose source `resolve` reads once: every later call
 * answers the first resolution, and a failed resolution is read again by the
 * next call.
 *
 * @internal
 */
export function auditPrincipal(
  id: string,
  resolve: () => Promise<AuditSource>,
): AuditPrincipal {
  let resolution: Promise<AuditSource> | undefined;
  return {
    id,
    auditSource() {
      resolution ??= resolve().catch((error: unknown) => {
        resolution = undefined;
        throw error;
      });
      return resolution;
    },
  };
}

/**
 * The principal of a call chain whose source is known when it starts: a cron,
 * an automation step, or a member the trail has already erased.
 *
 * @internal
 */
export function fixedAuditPrincipal(source: AuditSource): AuditPrincipal {
  return auditPrincipal(source.actor.id, () => Promise.resolve(source));
}

/**
 * The principal of a step of the automation procedure `step.procedureId`: the
 * procedure is the system actor, named by `procedureName` when the run has one
 * and by its id otherwise, and the run id lands in the origin. Both
 * `runAsAutomation` and the audit observer's fallback build it, so a step
 * records the same source either way.
 *
 * @internal
 */
export function automationAuditPrincipal(step: {
  procedureId: string;
  procedureName?: string;
  runId: string;
}): AuditPrincipal {
  return fixedAuditPrincipal({
    tenantId: DEFAULT_TENANT_ID,
    actor: {
      kind: "system",
      id: step.procedureId,
      name: step.procedureName ?? step.procedureId,
    },
    origin: { surface: "automation", runId: step.runId },
  });
}
