import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { runInBatches } from "../utils/run-in-batches/index";

const TENANTS_AT_ONCE = 8;

/** Runs `work` on every tenant id, the default one included, a few at a time. */
export async function forEachTenantId(
  work: (tenantId: string) => Promise<void>,
): Promise<void> {
  const tenants = await GetModel(TenantModel).getAll();
  const tenantIds = new Set([
    DEFAULT_TENANT_ID,
    ...tenants.map((tenant) => tenant._id),
  ]);
  await runInBatches([...tenantIds], TENANTS_AT_ONCE, work);
}

const tenantsBeingDeleted = new Set<string>();

/**
 * Stops the audit observer recording the events of `tenantId`, from now on and
 * for the writes it already holds: the tenant's trail is about to be purged,
 * and what the deletion and the handlers after it write must not outlive it.
 * It holds in this process only, which runs every handler of the deletion,
 * until a tenant of that id is provisioned again or the deletion fails.
 */
export function markTenantBeingDeleted(tenantId: string): void {
  tenantsBeingDeleted.add(tenantId);
}

/** Lets the audit observer record the events of `tenantId` again: its deletion failed, or a tenant of that id is being provisioned. */
export function unmarkTenantBeingDeleted(tenantId: string): void {
  tenantsBeingDeleted.delete(tenantId);
}

/** Whether the audit observer drops the events of `tenantId`: its deletion started in this process. */
export function isTenantBeingDeleted(tenantId: string): boolean {
  return tenantsBeingDeleted.has(tenantId);
}

/** Logs what the audit trail could not do: `what`. */
export function logAuditFailure(what: string, error: Error | string): void {
  Logging.Error(
    `[dms] the audit trail could not ${what}: ${error instanceof Error ? error.message : error}`,
  );
}

const pendingRecordings = new Set<Promise<void>>();

/**
 * Leaves `recording` to end in the background, so no request waits for the
 * event store to take its events. A failure is logged as what the trail could
 * not do: `what`.
 */
export function recordInBackground(
  what: string,
  recording: Promise<void>,
): void {
  const settled: Promise<void> = recording
    .catch((error: unknown) => {
      logAuditFailure(what, error instanceof Error ? error : String(error));
    })
    .finally(() => pendingRecordings.delete(settled));
  pendingRecordings.add(settled);
}

/**
 * Resolves once every recording left in the background has stored its events or
 * logged why it could not. The module awaits it on `stop()`, after it
 * unregistered the observer, so no insert outlives the module's context. A
 * member's erasure and a workspace's purge await it first, or they would miss
 * the events that land after them.
 */
export async function settleObservedWrites(): Promise<void> {
  await Promise.allSettled(pendingRecordings);
}
