import { GetMetadata } from "@antelopejs/interface-core";
import type { DecoratorTarget } from "@antelopejs/interface-core/decorators";
import { getTablesForSchema } from "@antelopejs/interface-database-decorators";

/**
 * Whether a table class left its writes out of the audit trail.
 *
 * @internal
 */
export class AuditTrailExclusionMeta {
  public static key = Symbol();

  public excluded = false;

  constructor(public readonly target: DecoratorTarget) {}

  /** A table class derived from an excluded one is excluded too. */
  public inherit(parent: AuditTrailExclusionMeta): void {
    this.excluded ||= parent.excluded;
  }
}

/**
 * Whether the table `table` of the schema `schema` is registered by a class
 * marked with `ExcludeFromAuditTrail`.
 *
 * @internal
 */
export function isExcludedFromAuditTrail(
  schema: string,
  table: string,
): boolean {
  const tables = getTablesForSchema(schema);
  return (
    tables !== undefined &&
    Object.hasOwn(tables, table) &&
    GetMetadata(tables[table], AuditTrailExclusionMeta).excluded
  );
}
