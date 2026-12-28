import { z } from "zod";
import { type Json, type JsonObject, jsonObjectSchema } from "./json";

/** The field of a tenant-scoped entity's rows that names their tenant. */
export const TENANT_ID_FIELD = "tenantId";

/** The tenant of `row`, its `tenantId` as text: an entity may declare the field as a number. */
export function tenantIdOf(row: JsonObject): string | undefined {
  const id = z.union([z.string(), z.number()]).safeParse(row[TENANT_ID_FIELD]);
  return id.success ? String(id.data) : undefined;
}

/** The rows of `rows` that belong to the tenant `tenant`: those whose `tenantId` is its id. */
export function tenantRows(
  rows: readonly JsonObject[],
  tenant: string,
): JsonObject[] {
  return rows.filter((row) => tenantIdOf(row) === tenant);
}

const rowsSchema = z.array(jsonObjectSchema);

/**
 * The value a fixture answers under the tenant `tenant`: its rows of that
 * tenant when the fixture is `scoped`, that is, holds the rows of a
 * tenant-scoped entity; `value` as it is otherwise, and with no tenant.
 */
export function fixtureForTenant(
  value: Json,
  scoped: boolean,
  tenant: string | undefined,
): Json {
  if (tenant === undefined || !scoped) return value;
  const rows = rowsSchema.safeParse(value);
  return rows.success ? tenantRows(rows.data, tenant) : value;
}
