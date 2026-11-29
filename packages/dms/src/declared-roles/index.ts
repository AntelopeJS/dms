import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import { GetPermissions } from "@antelopejs/interface-dms/permissions";
import { runTenantLifecycleOperation } from "@antelopejs/interface-dms/tenant-lifecycle";
import { DeclaredRoleModel, membersHoldingRole } from "../db";
import { notifyMenuAccessChanged } from "../implementations/dms/page";
import {
  listRoleDeclarations,
  onRoleDeclarationsChanged,
} from "../implementations/dms/roles";
import { catalogueOf } from "./grants";
import { type DeclaredRoleResult, syncTenantDeclaredRoles } from "./provision";

/** How long a burst of declarations waits before the tenants are synced. */
const SYNC_DELAY_MS = 1000;

async function notifyHolders(
  tenantId: string,
  results: DeclaredRoleResult[],
): Promise<void> {
  const members = GetModel(TenantMemberModel, tenantId);
  for (const { roleId, permissionsChanged } of results) {
    if (!permissionsChanged) continue;
    const holders = await membersHoldingRole(members, roleId)
      .pluck("userId")
      .run();
    notifyMenuAccessChanged(
      tenantId,
      holders.map((holder) => holder.userId),
    );
  }
}

/**
 * Brings the declared roles of `tenantId` to the declarations modules hold
 * right now, against the permissions registered right now.
 */
export async function syncDeclaredRoles(
  tenantId: string,
): Promise<DeclaredRoleResult[]> {
  const roles = listRoleDeclarations();
  if (roles.length === 0) return [];
  const results = await syncTenantDeclaredRoles(
    tenantId,
    roles,
    catalogueOf(await GetPermissions()),
  );
  const changed = results.filter(
    ({ outcome }) => outcome === "created" || outcome === "updated",
  );
  if (changed.length > 0)
    Logging.Info(
      `[dms] declared roles of tenant '${tenantId}': ${changed.map(({ key, outcome }) => `${key} ${outcome}`).join(", ")}`,
    );
  for (const { key } of results.filter(({ outcome }) => outcome === "taken"))
    Logging.Warn(
      `[dms] declared role "${key}" skipped in tenant '${tenantId}': a role of its name exists that the DMS did not create`,
    );
  await notifyHolders(tenantId, results);
  return results;
}

async function syncEveryTenant(): Promise<void> {
  if (listRoleDeclarations().length === 0) return;
  const tenants = await GetModel(TenantModel).table.pluck("_id").run();
  for (const { _id: tenantId } of tenants) {
    try {
      await runTenantLifecycleOperation(tenantId, () =>
        syncDeclaredRoles(tenantId),
      );
    } catch (error) {
      Logging.Error(
        `[dms] could not sync the declared roles of tenant '${tenantId}'`,
        error,
      );
    }
  }
}

/** The ids of the roles of `tenantId` the DMS created from a declaration. */
export async function listDeclaredRoleIds(
  tenantId: string,
): Promise<Set<string>> {
  const records = await GetModel(DeclaredRoleModel).listForTenant(tenantId);
  return new Set(records.map((record) => record.roleId));
}

/** Gives every tenant being provisioned its declared roles. */
export function registerDeclaredRolesProvisioning(): void {
  RegisterHook(Hook.TENANT_BEING_PROVISIONED, async ({ tenantId }) => {
    await syncDeclaredRoles(tenantId);
    return undefined;
  });
}

let running: Promise<void> | undefined;
let pending: ReturnType<typeof setTimeout> | undefined;
let stopListening: (() => void) | undefined;

function runSync(): void {
  pending = undefined;
  const previous = running ?? Promise.resolve();
  const next: Promise<void> = previous
    .then(syncEveryTenant)
    .catch((error: unknown) => {
      Logging.Error("[dms] could not sync the declared roles", error);
    })
    .finally(() => {
      if (running === next) running = undefined;
    });
  running = next;
}

function scheduleSync(): void {
  if (pending) clearTimeout(pending);
  pending = setTimeout(runSync, SYNC_DELAY_MS);
}

/**
 * Syncs every tenant's declared roles now that every module has started, and
 * again shortly after a module declares or withdraws roles later.
 */
export function startDeclaredRolesSync(): void {
  stopListening ??= onRoleDeclarationsChanged(scheduleSync);
  runSync();
}

/** Stops syncing and waits for a sync under way. */
export async function stopDeclaredRolesSync(): Promise<void> {
  stopListening?.();
  stopListening = undefined;
  if (pending) clearTimeout(pending);
  pending = undefined;
  await running;
}
