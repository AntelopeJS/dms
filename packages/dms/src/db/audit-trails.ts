import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { runInBatches } from "../utils/run-in-batches/index";
import { AuditEventModel } from "./models";

const TRAILS_AT_ONCE = 8;

/** Runs `work` on the audit trail of every tenant, the default one included, a few at a time. */
export async function forEachAuditTrail(
  work: (trail: AuditEventModel) => Promise<void>,
): Promise<void> {
  const tenants = await GetModel(TenantModel).getAll();
  const tenantIds = new Set([
    DEFAULT_TENANT_ID,
    ...tenants.map((tenant) => tenant._id),
  ]);
  await runInBatches([...tenantIds], TRAILS_AT_ONCE, (tenantId) =>
    work(GetModel(AuditEventModel, tenantId)),
  );
}
