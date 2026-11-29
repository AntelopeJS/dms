import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel } from "@antelopejs/interface-dms/db";
import type { RoleDeclaration } from "@antelopejs/interface-dms/roles";
import { type DeclaredRole, DeclaredRoleModel } from "../../../db";
import { declaredRolePermissions, type PermissionCatalogue } from "./grants";

/** What a role is, as far as telling the declared one from an edited one goes. */
export interface RoleContent {
  name: string;
  description?: string | null;
  permissions: readonly string[];
}

/** The digest of a role's name, description and permissions as a set. */
export function fingerprintOf(content: RoleContent): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        name: content.name,
        description: content.description ?? "",
        permissions: [...new Set(content.permissions)].sort(),
      }),
    )
    .digest("hex");
}

/**
 * - `created`: the role was never written in this tenant.
 * - `updated`: the role is as the DMS last wrote it, and the declaration changed since.
 * - `kept`: the role is as the declaration describes it.
 * - `edited`: an administrator changed it; it stays as they left it.
 * - `deleted`: an administrator deleted it; it is not made again.
 * - `taken`: a role of that name exists that the DMS did not write; it is not touched.
 */
export type DeclaredRoleOutcome =
  | "created"
  | "updated"
  | "kept"
  | "edited"
  | "deleted"
  | "taken";

export interface DeclaredRoleState {
  /** The digest recorded when the DMS last wrote the role, if it ever did. */
  recorded: string | undefined;
  /** The role the record names, if it still exists. */
  row: RoleContent | undefined;
  /** Whether a role of the declared name exists that no record names. */
  nameTaken: boolean;
  /** The digest of the role as the declaration now describes it. */
  wanted: string;
}

/** What to do with one declared role in one tenant: the whole rule for administrator edits. */
export function decideDeclaredRole({
  recorded,
  row,
  nameTaken,
  wanted,
}: DeclaredRoleState): DeclaredRoleOutcome {
  if (recorded === undefined) return nameTaken ? "taken" : "created";
  if (!row) return "deleted";
  if (fingerprintOf(row) !== recorded) return "edited";
  return recorded === wanted ? "kept" : "updated";
}

export interface DeclaredRoleResult {
  key: string;
  roleId: string;
  outcome: DeclaredRoleOutcome;
  /** Whether the write changed the permissions members of the role hold. */
  permissionsChanged: boolean;
}

/** The role id of a declared role in a tenant, the same on every replica. */
export function declaredRoleId(tenantId: string, key: string): string {
  return `declared-${tenantId}-${key}`;
}

/** Inserts a record under its stable id: the loser of a race between replicas finds the winner's row. */
async function insertRecord(
  records: DeclaredRoleModel,
  row: DeclaredRole,
): Promise<void> {
  try {
    await records.insert(row);
  } catch (error) {
    if ((await records.get(row._id)) === undefined) throw error;
  }
}

/** Inserts a declared role under its stable id, as {@link insertRecord} does. */
async function insertRole(
  roles: RoleModel,
  row: RoleContent & { _id: string; createdAt: Date; updatedAt: Date },
): Promise<void> {
  try {
    await roles.insert({ ...row, permissions: [...row.permissions] });
  } catch (error) {
    if ((await roles.get(row._id)) === undefined) throw error;
  }
}

function sameMembers(left: readonly string[], right: readonly string[]) {
  const set = new Set(left);
  return set.size === new Set(right).size && right.every((id) => set.has(id));
}

async function syncOne(
  tenantId: string,
  role: RoleDeclaration,
  catalogue: PermissionCatalogue,
): Promise<DeclaredRoleResult> {
  const roles = GetModel(RoleModel, tenantId);
  const records = GetModel(DeclaredRoleModel);
  const recordId = `${tenantId}:${role.key}`;
  const desired = {
    name: role.name.trim(),
    description: role.description ?? "",
    permissions: await declaredRolePermissions(role, catalogue),
  };
  const wanted = fingerprintOf(desired);
  let record = await records.get(recordId);
  if (!record) {
    const own = await roles.get(declaredRoleId(tenantId, role.key));
    if (own) {
      await insertRecord(records, {
        _id: recordId,
        tenantId,
        key: role.key,
        roleId: own._id,
        fingerprint: fingerprintOf(own),
        writtenAt: new Date(),
      });
      record = await records.get(recordId);
    }
  }
  const row = record ? await roles.get(record.roleId) : undefined;
  const outcome = decideDeclaredRole({
    recorded: record?.fingerprint,
    row,
    nameTaken: !record && (await roles.getByName(desired.name)) !== undefined,
    wanted,
  });
  const roleId = record?.roleId ?? declaredRoleId(tenantId, role.key);
  const now = new Date();
  if (outcome === "created") {
    await insertRole(roles, {
      _id: roleId,
      ...desired,
      createdAt: now,
      updatedAt: now,
    });
    await insertRecord(records, {
      _id: recordId,
      tenantId,
      key: role.key,
      roleId,
      fingerprint: wanted,
      writtenAt: now,
    });
  } else if (outcome === "updated") {
    await roles.update(roleId, { ...desired, updatedAt: now });
    await records.update(recordId, { fingerprint: wanted, writtenAt: now });
  }
  return {
    key: role.key,
    roleId,
    outcome,
    permissionsChanged:
      outcome === "updated" &&
      !sameMembers(row?.permissions ?? [], desired.permissions),
  };
}

/**
 * Brings the declared roles of one tenant to `roles`, never undoing what an
 * administrator did. A second run changes nothing, and two replicas running
 * it at once write the same rows under the same ids.
 */
export async function syncTenantDeclaredRoles(
  tenantId: string,
  roles: readonly RoleDeclaration[],
  catalogue: PermissionCatalogue,
): Promise<DeclaredRoleResult[]> {
  const results: DeclaredRoleResult[] = [];
  for (const role of roles)
    results.push(await syncOne(tenantId, role, catalogue));
  return results;
}
