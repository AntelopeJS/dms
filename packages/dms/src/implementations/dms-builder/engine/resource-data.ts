import { Schema } from "@antelopejs/interface-database";
import { isPerTenantSchema } from "./query-emit";

/**
 * Delete every row of a resource's database table. `@Fixture` re-seeds a table
 * whose row count is 0, so wiping the rows lets a later resource that reuses the
 * name/table seed cleanly instead of inheriting stale documents.
 *
 * DB-agnostic (goes through the `@antelopejs/interface-database` abstraction, the
 * same handle the fixture loader uses). Returns `undefined` when the data was
 * cleared or there was nothing to clear (schema not registered — e.g. no DB
 * wired); returns a detail string when rows remain, because a wired DB failed the
 * delete or because they belong to the tenants of a per-tenant schema, so the
 * caller can surface a `data_not_dropped` warning.
 */
export async function dropResourceData(
  schemaId: string,
  tableName: string,
): Promise<string | undefined> {
  const schema = Schema.get(schemaId);
  if (!schema) {
    return undefined;
  }
  try {
    await schema.instance().table(tableName).delete().run();
    return isPerTenantSchema(schemaId)
      ? "the rows of each tenant are left in place"
      : undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
