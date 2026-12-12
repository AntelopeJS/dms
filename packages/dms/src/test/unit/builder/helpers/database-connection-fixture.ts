import type { ProjectConfigStep } from "@antelopejs/interface-dms-builder";
import { configureProjectWithVariables } from "../../../../implementations/dms-builder/engine";
import { expectOk } from "../harness";

export const CATALOG = "@antelopejs/interface-database-catalog";
export const DATABASE = "@antelopejs/interface-database";
export const PASSWORD = "s3cret-pw";
export const URL = `postgres://reader:${PASSWORD}@db.example:5432/erp?sslmode=require`;

function connectSteps(
  connection: string,
  tables: ProjectConfigStep,
): ProjectConfigStep[] {
  const driver = `builder-db-${connection}`;
  const catalog = {
    importOverrides: [{ interface: CATALOG, source: driver, id: connection }],
  };
  return [
    {
      op: "AddModule",
      id: driver,
      entry: {
        source: {
          type: "package",
          package: "@antelopejs/postgres",
          version: "^0.2.1",
        },
        config: { mode: "external" },
        env: { url: `BUILDER_DB_${connection.toUpperCase()}_URL` },
        exportPriority: { [DATABASE]: -1 },
      },
    },
    tables,
    { op: "ConfigureModule", id: "dms-builder", entry: catalog },
    { op: "ConfigureModule", id: "dms-assistant", entry: catalog },
  ];
}

export function tablesEntry(connection: string) {
  return {
    importOverrides: [
      { interface: DATABASE, source: `builder-db-${connection}` },
    ],
  };
}

export function connect(connection: string, tables: ProjectConfigStep): void {
  expectOk(
    configureProjectWithVariables(connectSteps(connection, tables), [
      {
        name: `BUILDER_DB_${connection.toUpperCase()}_URL`,
        value: URL,
      },
    ]),
    `connecting ${connection}`,
  );
}
