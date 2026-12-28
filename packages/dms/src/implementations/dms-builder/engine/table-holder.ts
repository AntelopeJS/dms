import {
  DatumStaticMetadata,
  getMetadata,
} from "@antelopejs/interface-database-decorators";
import * as accountTables from "@antelopejs/interface-dms/auth/db/tables";
import * as lifecycleHolderTables from "@antelopejs/interface-dms/db/internal/lifecycleHolder.table";
import * as tenantLifecycleTables from "@antelopejs/interface-dms/db/internal/tenantLifecycle.table";
import * as publicTables from "@antelopejs/interface-dms/db/tables";
import { isClass } from "@antelopejs/interface-dms/utils/internal/type-check";
import * as runtimeTables from "../../../db/tables";
import { listResourceRecords, type ResourceRecord } from "./resource-index";

type TableLocation = Pick<ResourceRecord, "schema" | "tableName">;

function sameTable(a: TableLocation, b: TableLocation): boolean {
  return a.schema === b.schema && a.tableName === b.tableName;
}

/** The tables the DMS itself registers. */
function dmsTables(): TableLocation[] {
  return [
    accountTables,
    publicTables,
    lifecycleHolderTables,
    tenantLifecycleTables,
    runtimeTables,
  ]
    .flatMap((tables): unknown[] => Object.values(tables))
    .filter(isClass)
    .flatMap((exported) => {
      const { schemaName, tableName } = getMetadata(
        exported,
        DatumStaticMetadata,
      );
      return schemaName && tableName ? [{ schema: schemaName, tableName }] : [];
    });
}

/**
 * What already keeps its rows in a table, as a sentence's subject: the DMS, or a resource other
 * than `ref`. Nothing when the table is free.
 */
export function tableHolder(
  table: TableLocation,
  ref: string,
): string | undefined {
  if (dmsTables().some((held) => sameTable(held, table))) {
    return "the DMS";
  }
  const other = listResourceRecords().find(
    (record) => record.ref !== ref && sameTable(record, table),
  );
  return other && `the resource "${other.ref}"`;
}
