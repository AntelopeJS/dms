import path from "node:path";
import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import type {
  MappedField,
  MappedRelation,
  MappedResource,
  MapResourcesInput,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  GetMapping,
  ListResources,
} from "../../../../implementations/dms-builder";
import {
  type CatalogConnection,
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../../implementations/dms-builder/engine";
import { defined } from "../../../helpers/defined";
import { INFO } from "../analysis-catalog";
import {
  createFixture,
  destroyFixture,
  expectOk,
  fixtureRoot,
} from "../harness";
import { MODULE } from "../mapped-database";
import { reloadedAtOnce } from "../reload-stub";
import { projectFile } from "./project-files";
import { Column, Relation } from "./shop-orders";

/** Declares a stub catalog connection with an instant module reload. */
export function connectStubCatalog(
  catalog: Partial<CatalogConnection>,
  connection = "erp",
): void {
  setCatalogConnectionsForTests({ [connection]: catalog });
  setModuleReloadForTests(reloadedAtOnce);
}

/** Declares one catalog connection that describes `relations` and cannot profile them. */
export function connectCatalog(
  relations: RelationDescription[],
  connection = "shop",
): void {
  connectStubCatalog(
    {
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
    connection,
  );
}

/** Opens a fresh fixture app with a `shop` catalog backed by `relations` and `profile`. */
export function openShopCatalog(
  relations: () => RelationDescription[],
  profile: NonNullable<CatalogConnection["Profile"]>,
): void {
  createFixture({ modules: [MODULE] });
  connectStubCatalog(
    {
      async Info() {
        return INFO;
      },
      async ListRelations() {
        return relations();
      },
      async DescribeRelations(names: string[]) {
        return relations().filter((description) =>
          names.includes(`${description.schema}.${description.name}`),
        );
      },
      Profile: profile,
      async CheckReference() {
        return {
          status: "ok",
          value: {
            containment: 1,
            checkedRows: 10,
            sampled: false,
            targetIsKey: true,
          },
        };
      },
    },
    "shop",
  );
}

export function removeCatalog(): void {
  setCatalogConnectionsForTests();
  setModuleReloadForTests();
  destroyFixture();
}

/** The text of a file the engine wrote under the fixture module's `src`. */
export function moduleFile(relative: string, module = MODULE): string {
  return projectFile(
    fixtureRoot(),
    path.join("modules", module, "src", relative),
  );
}

/** What the workspace sends to map a relation again from what `GetMapping` read back. */
export function asMapped(entry: MappedRelation): MappedResource {
  const { resource } = entry;
  const mapped: MappedResource = {
    relation: resource.relation,
    title: resource.title.value,
    tableView: resource.tableView.value,
    writable: resource.writable.value,
    fields: resource.fields
      .filter((field) => entry.included.includes(field.column))
      .map((field) => {
        const sent: MappedField = {
          column: field.column,
          label: field.label.value,
          listable: field.listable.value,
          filterable: field.filterable.value,
          sortable: field.sortable.value,
          searchable: field.searchable.value,
        };
        if (field.relation) {
          sent.relation = field.relation.value;
        } else {
          sent.declared = field.declared.value;
        }
        if (field.display) {
          sent.display = field.display.value;
        }
        return sent;
      }),
  };
  if (resource.label.value) {
    mapped.label = resource.label.value;
  }
  if (resource.tabs) {
    mapped.tabs = resource.tabs.value;
  }
  return mapped;
}

/** Reads `GetMapping` and asserts that `relation` is present, returning its entry. */
export async function mappedRelation(
  relation: string,
  connection = "shop",
  module = MODULE,
): Promise<MappedRelation> {
  const read = expectOk(await GetMapping(connection, module), "GetMapping");
  const found = read.find((entry) => entry.resource.relation === relation);
  expect(found, `${relation} in GetMapping`).to.not.equal(undefined);
  return defined(found);
}

/** Sorted table names of every mapped resource in the fixture. */
export async function mappedTables(): Promise<string[]> {
  return (await ListResources()).map((resource) => resource.tableName).sort();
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
