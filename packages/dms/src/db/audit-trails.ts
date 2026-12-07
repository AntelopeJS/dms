import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { runInBatches } from "../utils/run-in-batches/index";
import { AuditEventModel } from "./models";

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

/** Runs `work` on the audit trail of every tenant, the default one included, a few at a time. */
export async function forEachAuditTrail(
  work: (trail: AuditEventModel) => Promise<void>,
): Promise<void> {
  await forEachTenantId((tenantId) =>
    work(GetModel(AuditEventModel, tenantId)),
  );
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
