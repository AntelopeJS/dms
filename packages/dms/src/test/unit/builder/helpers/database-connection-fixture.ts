import fs from "node:fs";
import path from "node:path";
import type { InterfaceConnection } from "@antelopejs/interface-core";
import type { ProjectConfigStep } from "@antelopejs/interface-dms-builder";
import { configureProjectWithVariables } from "../../../../implementations/dms-builder/engine";
import { createFixture, expectOk, type Fixture } from "../harness";
import { gitInit } from "./processes";

export const CATALOG = "@antelopejs/interface-database-catalog";
export const DATABASE = "@antelopejs/interface-database";
export const PASSWORD = "s3cret-pw";
export const URL = `postgres://reader:${PASSWORD}@db.example:5432/erp?sslmode=require`;
export const BOTH_DATABASES = ["builder-db-erp", "mongodb"];

/** A lookup answering each module's connections to `interface-database` by the providers it lists. */
export function databaseConnectionsOf(
  providersOf: Map<string, string[]>,
): (moduleId: string, interfaceId: string) => InterfaceConnection[] {
  return (moduleId, interfaceId) =>
    interfaceId !== DATABASE
      ? []
      : (providersOf.get(moduleId) ?? []).map((provider, index) => ({
          path: `${provider}.js`,
          provider,
          selected: index === 0,
        }));
}

export interface ConnectOptions {
  driverPackage?: string;
  version?: string;
  url?: string;
}

function connectSteps(
  connection: string,
  tables: ProjectConfigStep | undefined,
  options: ConnectOptions,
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
          package: options.driverPackage ?? "@antelopejs/postgres",
          version: options.version ?? "^0.2.1",
        },
        config: { mode: "external" },
        env: { url: `BUILDER_DB_${connection.toUpperCase()}_URL` },
        exportPriority: { [DATABASE]: -1 },
      },
    },
    ...(tables ? [tables] : []),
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

export function connect(
  connection: string,
  tables?: ProjectConfigStep,
  options: ConnectOptions = {},
): void {
  expectOk(
    configureProjectWithVariables(connectSteps(connection, tables, options), [
      {
        name: `BUILDER_DB_${connection.toUpperCase()}_URL`,
        value: options.url ?? URL,
      },
    ]),
    `connecting ${connection}`,
  );
}

/** Creates a fixture initialized as a git repo with `.env` ignored. */
export function createGitEnvFixture(modules: string[]): Fixture {
  const app = createFixture({ modules });
  gitInit(app.root);
  fs.writeFileSync(path.join(app.root, ".gitignore"), ".env\n");
  return app;
}

/** Creates a git-initialized fixture with `dms-builder`, `dms-assistant`, and an `erp` connection. */
export function createConnectedErpFixture(): Fixture {
  const app = createGitEnvFixture(["dms-builder", "dms-assistant"]);
  connect("erp", {
    op: "CreateLocalModule",
    id: "erp-tables",
    path: "modules/erp-tables",
    entry: tablesEntry("erp"),
    connection: "erp",
  });
  return app;
}
