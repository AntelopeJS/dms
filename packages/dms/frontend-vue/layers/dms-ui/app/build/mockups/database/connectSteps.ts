import { connectionUrl, type ConnectTarget } from "./connectUrl";
import { ENGINES, type DatabaseEngine } from "./engines";
import type {
  ConnectionAccess,
  DriverPackage,
  ModuleEntryInput,
  ProjectConfigStep,
  ProjectModules,
  ProjectVariable,
} from "./types";

const CATALOG_INTERFACE = "@antelopejs/interface-database-catalog";
const DATABASE_INTERFACE = "@antelopejs/interface-database";
const STATEMENT_TIMEOUT_MS = 30_000;
/**
 * Below the default of 0, so a module that does not pin `interface-database`
 * keeps the project's own database.
 */
const DRIVER_EXPORT_PRIORITY = -1;
const MANAGED_PREFIX = "builder-db";
const MODULES_DIRECTORY = "modules";

/** The names the builder manages for a connection: the modules that serve it and the variables that hold its URL. */
export interface ManagedNames {
  driverModule: string;
  tablesModule: string;
  variable: string;
  /** Holds the database name, for an engine that reads it beside the URL. */
  databaseVariable: string;
}

/** The names the builder gives a connection id, which the project's configuration carries from then on. */
export function managedNames(connection: string): ManagedNames {
  const prefixed = `${MANAGED_PREFIX}-${connection}`;
  const variable = (suffix: string) =>
    `${prefixed}-${suffix}`.toUpperCase().replaceAll("-", "_");
  return {
    driverModule: prefixed,
    tablesModule: `${prefixed}-tables`,
    variable: variable("url"),
    databaseVariable: variable("database"),
  };
}

function driverEntry(
  engine: DatabaseEngine,
  names: ManagedNames,
  driver: DriverPackage,
): ModuleEntryInput {
  const spec = ENGINES[engine];
  const entry: ModuleEntryInput = {
    source: {
      type: "package",
      package: driver.package,
      version: driver.version,
    },
    config: { mode: "external", statementTimeoutMs: STATEMENT_TIMEOUT_MS },
    env: spec.separateDatabase
      ? { url: names.variable, database: names.databaseVariable }
      : { url: names.variable },
    exportPriority: { [DATABASE_INTERFACE]: DRIVER_EXPORT_PRIORITY },
  };
  if (spec.rawInterface) entry.disabledExports = [spec.rawInterface];
  return entry;
}

/** The development values the batch writes into `.env`: the URL and, when the driver reads it apart, the database. */
export function connectVariables(target: ConnectTarget): ProjectVariable[] {
  const names = managedNames(target.connection);
  const url = {
    name: names.variable,
    value: connectionUrl(target.engine, target.fields),
  };
  return ENGINES[target.engine].separateDatabase
    ? [url, { name: names.databaseVariable, value: target.fields.database }]
    : [url];
}

/** The step that gives a connection its access, which dms-database holds. */
export function accessStep(
  dmsDatabase: string,
  connection: string,
  access: ConnectionAccess,
): ProjectConfigStep {
  return {
    op: "ConfigureModule",
    id: dmsDatabase,
    entry: { config: { externalConnections: { [connection]: { access } } } },
  };
}

/**
 * What registers the connection with dms-database, so its console lists and
 * browses it: the project's own database first, which a plain import of
 * `interface-database` reaches, then the connection on `interface-database`
 * and on the catalog under its id, and the access it is given.
 */
function dmsDatabaseStep(
  dmsDatabase: string,
  ownDatabase: string,
  connection: { id: string; driverModule: string; access: ConnectionAccess },
): ProjectConfigStep {
  const { id, driverModule, access } = connection;
  return {
    op: "ConfigureModule",
    id: dmsDatabase,
    entry: {
      importOverrides: [
        { interface: DATABASE_INTERFACE, source: ownDatabase },
        { interface: DATABASE_INTERFACE, source: driverModule, id },
        { interface: CATALOG_INTERFACE, source: driverModule, id },
      ],
      config: { externalConnections: { [id]: { access } } },
    },
  };
}

/**
 * The `ConfigureProject` batch that connects a new database: the driver
 * module, the module that holds its tables, the catalog connection on the
 * project's own module, dms-database's registration with the access chosen,
 * and a pin to the own database for each module that needs one.
 */
export function connectSteps(
  target: ConnectTarget,
  access: ConnectionAccess,
  project: ProjectModules,
  driver: DriverPackage,
): ProjectConfigStep[] {
  const id = target.connection;
  const names = managedNames(id);
  const steps: ProjectConfigStep[] = [
    {
      op: "AddModule",
      id: names.driverModule,
      entry: driverEntry(target.engine, names, driver),
    },
    {
      op: "CreateLocalModule",
      id: names.tablesModule,
      path: `${MODULES_DIRECTORY}/${names.tablesModule}`,
      entry: {
        importOverrides: [
          { interface: DATABASE_INTERFACE, source: names.driverModule },
        ],
      },
      connection: id,
    },
    {
      op: "ConfigureModule",
      id: project.self,
      entry: {
        importOverrides: [
          { interface: CATALOG_INTERFACE, source: names.driverModule, id },
        ],
      },
    },
  ];
  if (project.dmsDatabase && project.ownDatabase) {
    steps.push(
      dmsDatabaseStep(project.dmsDatabase, project.ownDatabase, {
        id,
        driverModule: names.driverModule,
        access,
      }),
    );
  }
  for (const { module, provider } of project.databasePins) {
    steps.push({
      op: "ConfigureModule",
      id: module,
      entry: {
        importOverrides: [{ interface: DATABASE_INTERFACE, source: provider }],
      },
    });
  }
  return steps;
}
