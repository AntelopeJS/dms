import { Controller, Get, Parameter } from "@antelopejs/interface-api";
import type {
  RelationDescription,
  RelationSummary,
} from "@antelopejs/interface-database-catalog";
import { catalogOf } from "../implementations/dms-builder/engine/catalog-connection";
import { catalogSchema, type ExplorerSchemaAnswer } from "./database-schema";
import { MOCKUP_API } from "./fixtures";
import { MockupOwnerController } from "./owner-controller";
import { nameOf, notFound } from "./refusals";
import type { MockupStore } from "./store";

/** The most relations one `DescribeRelations` call is asked for, as the builder's analysis asks. */
const DESCRIBE_BATCH = 20;

/** The `"schema.name"` of each relation of `summaries`. */
function namesOf(summaries: readonly RelationSummary[]): string[] {
  return summaries.map(({ schema, name }) => `${schema}.${name}`);
}

/** Every relation of the connection's catalog in full, described one batch at a time. */
async function describeAll(
  catalog: NonNullable<ReturnType<typeof catalogOf>>,
): Promise<RelationDescription[]> {
  const names = namesOf(await catalog.ListRelations());
  const described: RelationDescription[] = [];
  for (let start = 0; start < names.length; start += DESCRIBE_BATCH) {
    described.push(
      ...(await catalog.DescribeRelations(
        names.slice(start, start + DESCRIBE_BATCH),
      )),
    );
  }
  return described;
}

/**
 * Registers `GET /api/mockup/:name/database`, the schema of the database a
 * mockup's `data.connection` names, read through the DMS's database catalog:
 * its relations, their columns, and the foreign keys between them. A 404
 * names what is missing: the mockup, or its connection when the spec has none
 * or the catalog knows no connection by that id.
 */
export function registerDatabaseRoutes(store: MockupStore) {
  class MockupDatabaseController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/database")
    async database(
      @Parameter("name") rawName: string,
    ): Promise<ExplorerSchemaAnswer> {
      await this.assertOwner();
      const state = await store.state(nameOf(rawName));
      if (!state) throw notFound("mockup");
      const catalog =
        state.connection === undefined
          ? undefined
          : catalogOf(state.connection);
      if (!catalog) throw notFound("connection");
      return { tables: catalogSchema(await describeAll(catalog)) };
    }
  }
  return MockupDatabaseController;
}
