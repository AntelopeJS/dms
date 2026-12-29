import { InterfaceFunction } from "@antelopejs/interface-core";
import type { ProjectConfigOpts, ProjectConfigResult } from "./project";
import type { OpResult } from "./results";

/**
 * The engines a database can be checked on, by the name `CheckDatabaseConnection` takes, each with
 * the URL schemes it accepts, colon included. `mysql` covers MariaDB too: the same client and the
 * same catalog answer both.
 */
export const DATABASE_ENGINE_SCHEMES = {
  postgres: ["postgres:", "postgresql:"],
  mysql: ["mysql:"],
  mongodb: ["mongodb:", "mongodb+srv:"],
  rethinkdb: ["rethinkdb:"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/** An engine of `DATABASE_ENGINE_SCHEMES`. */
export type DatabaseEngine = keyof typeof DATABASE_ENGINE_SCHEMES;

/** The database to check: its engine, and a URL of that engine's scheme. */
export interface DatabaseCheckInput {
  engine: DatabaseEngine;
  /**
   * A MySQL, MongoDB or RethinkDB URL that names no database gets no access once
   * the account has signed in, and a `reason` that says so.
   */
  url: string;
}

/** What a live check of a database found. */
export interface DatabaseAccess {
  /** Whether a server answered, even to refuse the sign-in. */
  reachable: boolean;
  /**
   * The round trip of the first query the signed-in account made, in
   * milliseconds rounded up. Absent when no account signed in.
   */
  latencyMs?: number;
  /** The account the server reports. */
  user?: string;
  /** The account may read at least one relation, or it sees none. */
  canRead: boolean;
  /** The account may insert, update or delete in at least one relation, or create a table. */
  canWrite: boolean;
  /** A short sentence for the person who connects, whenever the database cannot be read. Never holds the URL, the password or a query. */
  reason?: string;
}

/** One of the builder's catalog connections, with what its provider's `Info()` answers about it. */
export interface CatalogConnectionEntry {
  /** The id the DMS's entry gives the connection in its `importOverrides`. */
  id: string;
  /** The access dms-database grants the connection, as {@link EntryConnection.access} reads it. */
  access?: "read" | "read-write";
  /** The engine's name, e.g. `postgresql`. */
  engine?: string;
  /** The server's version. */
  version?: string;
  /** The database the connection is on. */
  database?: string;
  /** The role the connection runs as. */
  role?: string;
  /** Why the provider did not answer, in place of the fields above. */
  error?: string;
}

/**
 * The `interface-database` pin a module needs once a module that uses it pins another database:
 * core passes that pin on to the modules that import it, which would then be reached with two
 * bindings.
 */
export interface DatabasePin {
  /** Id of the module that needs the pin. */
  module: string;
  /** Id of the module to pin it to, the project's own database. */
  provider: string;
}

/** A driver module of an engine, and the range of its versions a project can install. */
export interface DriverPackage {
  /** The npm package, such as `@antelopejs/postgres`. */
  package: string;
  /** A semver range, such as `>=0.4.1 <0.5.0`. */
  version: string;
}

/** What connecting a database needs to know about the project. */
export interface DatabaseProject {
  /** The modules the project's configuration lists, by id. */
  modules: string[];
  /** The id of the module the builder runs in, the entry its catalog connections are declared on. */
  self: string;
  /** The project's own `interface-database` provider, when it has one. */
  ownDatabase?: string;
  /** The modules to pin to the own database before another one is connected. */
  databasePins: DatabasePin[];
  /** The id the configuration gives dms-database, when the project has it. */
  dmsDatabase?: string;
  /** The version of `@antelopejs/interface-database` the project resolves, when it resolves one. */
  interfaceDatabase?: string;
  /**
   * The driver to add for each engine, with a range of only the versions built for
   * `interfaceDatabase`. An engine with no driver built for it is absent.
   */
  drivers: Partial<Record<DatabaseEngine, DriverPackage>>;
}

/** A local module of the project, by its id in the configuration and its folder. */
export interface ConnectionModule {
  id: string;
  /** As the configuration writes it, not resolved to an absolute path. */
  path: string;
}

/** What a connection wired into the configuration, by module id. */
export interface ConnectionWiring {
  /** The connection's id. */
  connection: string;
  /** Id of the module that provides the connection's database. */
  driver: string;
  /** The local modules holding its tables: read through the driver, their record naming the connection. */
  modules: ConnectionModule[];
  /**
   * Local modules read through the driver whose record names no connection, as one made before
   * the record was: shown as the connection's tables module when it has no other, never removed.
   */
  unrecorded: ConnectionModule[];
  /**
   * Whether the driver was added for this connection alone, and goes with it: it is not the
   * project's own database, and no module or connection the removal leaves names it.
   */
  ownsDriver: boolean;
  /** The variable supplying the driver's `url`, when one does. */
  variable?: string;
  /** Every variable supplying the driver's configuration, `variable` among them. */
  variables: string[];
}

/**
 * A connection's details as its URL holds them, the password left out. The URL is
 * the one the project's `.env` sets.
 */
export interface ConnectionDetails {
  /** Without the colon, such as `postgresql`. */
  scheme: string;
  host: string;
  /** Empty when the URL names none. */
  port: string;
  /** Read from the URL's path; empty when it has none. */
  database: string;
  /** From the user part of the URL, not from a `user` parameter. */
  user: string;
  /** Whether the URL holds one, in its user part or as a `password` parameter. */
  hasPassword: boolean;
  /** The URL parameters, `sslmode` among them, without those that hold a password or a token. */
  options: Record<string, string>;
}

/** A connection's wiring, and its details when its URL can be read. */
export interface DatabaseConnection {
  wiring: ConnectionWiring;
  /** Absent when no variable supplies the URL, `.env` does not set it, or it holds no URL. */
  details?: ConnectionDetails;
}

/** One `interface-database` or `interface-database-catalog` binding a module entry declares. */
export interface EntryConnection {
  interface: string;
  /** The module that provides the interface. */
  source: string;
  /** The connection's id; absent for a plain pin. */
  id?: string;
  /**
   * The access dms-database grants the connection: `read-write` only when its
   * `config.externalConnections.<id>.access` says so, else `read`. Absent for a plain pin.
   */
  access?: "read" | "read-write";
}

/**
 * The builder's catalog connections, each with the access the project's configuration gives it now,
 * and its provider's `Info()` or why it did not answer.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const ListDatabaseConnections =
  InterfaceFunction<() => Promise<CatalogConnectionEntry[]>>();

/**
 * Connects to a database the caller names and reports what its account may do, before any
 * connection is written. In development only: elsewhere it fails with `unsupported`. An input that
 * is not an engine and a URL of that engine's scheme fails with `invalid_config`, naming the fields
 * and never their values. The engine's client package must be installed in the project.
 *
 * Without that package, the answer is `reachable: false` and `reason` names the package to
 * install. The check ends within 15 seconds: a database that has not answered by then is
 * `reachable: false` too.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const CheckDatabaseConnection =
  InterfaceFunction<
    (input: DatabaseCheckInput) => Promise<OpResult<DatabaseAccess>>
  >();

/**
 * Adds what the configuration of each connection made before the connect flow registered it with
 * dms-database is missing. Succeeds with no file when nothing is. It never writes a connection's
 * `access`, so the one a person chose is kept. A project with no `antelope.config.ts` is
 * `unsupported`.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const RepairDatabaseConnections =
  InterfaceFunction<
    (opts?: ProjectConfigOpts) => Promise<OpResult<ProjectConfigResult>>
  >();

/**
 * The project's modules and the database pins connecting another database needs.
 *
 * The DMS's MCP tool `database_project` answers it as it is, so an agent plans a connect batch
 * from the same module ids and driver ranges as an owner-authenticated entry.
 *
 * A connect batch for `ConfigureProject` holds, in order, the driver of
 * `drivers`, a local module for the tables pinned to it, the catalog connection
 * on `self`, the same connection on `dmsDatabase` with its `access` when the
 * project has both `dmsDatabase` and `ownDatabase`, and one pin per entry of
 * `databasePins`.
 *
 * `invalid_config` when the configuration does not say plainly which database is the default, or
 * holds the entry of a module to pin in a way the builder cannot write a pin into, such as a
 * version string or a spread.
 */
export const GetDatabaseProject =
  InterfaceFunction<() => Promise<OpResult<DatabaseProject>>>();

/**
 * One connection's wiring and details; `not_found` when no module declares it.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const GetDatabaseConnection =
  InterfaceFunction<
    (connection: string) => Promise<OpResult<DatabaseConnection>>
  >();

/**
 * Takes a connection out of the configuration: its catalog connections, its registration with
 * dms-database and its access there, its tables module and that module's folder, and its driver
 * when it was added for this connection alone. The driver's variables leave `.env` and
 * `.env.example` with it, but one the configuration still names. The database itself is not
 * touched.
 *
 * `invalid_config` when the configuration may hold the connection's access where the builder cannot
 * read it, such as a variable, a spread or `antelope.<id>.json`.
 *
 * A removal is all or nothing: when the configuration cannot be written, the folder and `.env` are
 * put back. A connection no module declares is `unsupported`, and one whose folder holds the files
 * of a module that stays is `invalid_config`.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const RemoveDatabaseConnection =
  InterfaceFunction<
    (
      connection: string,
      opts?: ProjectConfigOpts,
    ) => Promise<OpResult<ProjectConfigResult>>
  >();

/**
 * Writes a connection's URL into the variable that supplies it, in the project's `.env`. It takes
 * effect at the next start. Answers the variable's name.
 *
 * A URL that names a user and no password keeps the current password, for the same host, port and
 * user only: any other is `invalid_config`. So is a URL of another scheme, `postgres:` and
 * `postgresql:` being one, and a variable the environment that started the project sets to another
 * value, which wins over `.env`.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const SetDatabaseConnectionUrl =
  InterfaceFunction<
    (connection: string, url: string) => Promise<OpResult<{ variable: string }>>
  >();

/**
 * The `interface-database` and `interface-database-catalog` bindings of the module entry `module`,
 * read from `antelope.config.ts` as written, whether core loads the module or not: a
 * `disabled: true` entry answers too. `not_found` when no entry has that id, and `unsupported`
 * when the project has no `antelope.config.ts`. An entry, its
 * `importOverrides` or a binding written in a way the builder cannot read, such as a variable or a
 * spread, fails with `invalid_config` rather than leaving a binding out. Writes nothing.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const ListEntryConnections =
  InterfaceFunction<(module: string) => Promise<OpResult<EntryConnection[]>>>();
