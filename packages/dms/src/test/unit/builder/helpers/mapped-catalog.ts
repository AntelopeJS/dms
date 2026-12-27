import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import type {
  MappedResource,
  MapResourcesInput,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../../implementations/dms-builder/engine";
import { destroyFixture } from "../harness";
import { MODULE } from "../mapped-database";
import { reloadedAtOnce } from "../reload-stub";
import { Column, Relation } from "./shop-orders";

/** Declares one catalog connection that describes `relations` and cannot profile them. */
export function connectCatalog(
  relations: RelationDescription[],
  connection = "shop",
): void {
  setCatalogConnectionsForTests({
    [connection]: {
      async ListRelations(schemas?: string[]) {
        return relations.filter(
          ({ schema }) => schemas === undefined || schemas.includes(schema),
        );
      },
      async DescribeRelations(names: string[]) {
        return relations.filter(({ schema, name }) =>
          names.includes(`${schema}.${name}`),
        );
      },
    },
  });
  setModuleReloadForTests(reloadedAtOnce);
}

export function removeCatalog(): void {
  setCatalogConnectionsForTests();
  setModuleReloadForTests();
  destroyFixture();
}

/** A table of text columns beside its `id` key. */
export function textTable(
  schema: string,
  name: string,
  columns: string[],
): RelationDescription {
  return {
    ...Relation(name, [
      Column("id", "string", { nullable: false }),
      ...columns.map((column) => Column(column, "string")),
    ]),
    schema,
  };
}

/** A read-only mapping of `relation` that lists `columns`. */
export function listing(
  relation: string,
  columns: string[],
  extra: Partial<MappedResource> = {},
): MappedResource {
  return {
    relation,
    tableView: true,
    writable: false,
    fields: columns.map((column) => ({ column })),
    ...extra,
  };
}

export function mappingOf(
  resources: MappedResource[],
  connection = "shop",
): MapResourcesInput {
  return { module: MODULE, connection, resources };
}

/** Each warning of a written mapping, or the error of a refused one, as text. */
export function answerText(result: OpResult<unknown>): string {
  return JSON.stringify(result.ok ? (result.warnings ?? []) : result.error);
}
