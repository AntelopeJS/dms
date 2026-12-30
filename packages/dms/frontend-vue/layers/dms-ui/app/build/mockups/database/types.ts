/**
 * The shapes the dms-assistant builder routes answer and take, as far as
 * connecting a database for a mockup reads them. They mirror
 * `@antelopejs/interface-dms-builder`; only the fields used here are listed.
 *
 * @packageDocumentation
 */

import type { JsonValue } from "#dms-core/app/types/json";
import type { DatabaseEngine } from "./engines";

/** What dms-database may do with a connection. */
export type ConnectionAccess = "read" | "read-write";

/** One catalog connection of the project, or why its provider did not answer. */
export interface DatabaseConnection {
  id: string;
  /** What the project lets dms-database do with it; absent from a builder that does not say. */
  access?: ConnectionAccess;
  engine?: string;
  database?: string;
  error?: string;
}

/** What `POST /database/connections/check` found of a URL, before anything is written. */
export interface DatabaseAccess {
  /** A server answered, even to refuse the sign-in. */
  reachable: boolean;
  canRead: boolean;
  canWrite: boolean;
  /** Why the database cannot be read; it never holds the URL or the password. */
  reason?: string;
  /** Set when the project lacks the engine's driver: the package, and the command that installs it. */
  install?: { package: string; command: string };
}

/** A driver module of an engine, and the range of its versions the project can install. */
export interface DriverPackage {
  package: string;
  version: string;
}

/** The modules the project's configuration lists, and what connecting a database needs of them. */
export interface ProjectModules {
  modules: string[];
  /** The id `antelope.config.ts` gives `@antelopejs/dms`. */
  self: string;
  ownDatabase?: string;
  /** The modules to pin to the own database, each importing `interface-database` without a pin. */
  databasePins: { module: string; provider: string }[];
  dmsDatabase?: string;
  drivers: Partial<Record<DatabaseEngine, DriverPackage>>;
}

export interface ModuleEntryInput {
  source?: Record<string, JsonValue>;
  config?: Record<string, JsonValue>;
  env?: Record<string, string>;
  importOverrides?: { interface: string; source: string; id?: string }[];
  exportPriority?: Record<string, number>;
  disabledExports?: string[];
}

export type ProjectConfigStep =
  | { op: "AddModule"; id: string; entry: ModuleEntryInput }
  | { op: "ConfigureModule"; id: string; entry: ModuleEntryInput }
  | {
      op: "CreateLocalModule";
      id: string;
      path: string;
      entry?: ModuleEntryInput;
      connection?: string;
    };

/** A variable's development value, written into `.env` before the configuration. */
export interface ProjectVariable {
  name: string;
  value: string;
}

/** Why a builder operation refused. */
export type BuilderError =
  | { code: "not_found"; ref: string }
  | { code: "duplicate_name"; name: string; scope: string }
  | { code: "invalid_config"; issues: { pointer: string; message: string }[] }
  | { code: "opaque_target"; path: string }
  | { code: "unsupported"; detail: string }
  | { code: "referential_integrity"; blockedBy: string[] }
  | { code: "stale"; ref: string; currentVersion: string }
  | {
      code: "typecheck_failed";
      diagnostics: { file: string; line: number; message: string }[];
    };

/** What a builder operation answers: its data, or the error that refused it. */
export type OpResult<T> =
  { ok: true; data: T } | { ok: false; error: BuilderError };

type ProposedKind = "fact" | "default";

interface Proposed<T> {
  value: T;
  kind: ProposedKind;
}

/** A column of a proposed relation; `relation` names the relation it refers to, when it is a relation column. */
export interface ProposedField {
  column: string;
  relation?: Proposed<string>;
}

/** A relation of the analysed database, with the verdicts the analysis reached. */
export interface ProposedResource {
  relation: string;
  tableView: Proposed<boolean>;
  title: Proposed<string>;
  fields: ProposedField[];
}

/** The local modules holding a connection's tables, by id, as `GET /database/connection` answers them. */
export interface ConnectionWiring {
  modules: { id: string }[];
  /** Modules read through the connection's driver whose record names no connection. */
  unrecorded: { id: string }[];
}

/** A relation a module maps, as `GET /database/mapping` reads it back from the module's code and the catalog. */
export interface MappedRelation {
  resource: ProposedResource;
}

/** A question the analysis could not settle. */
export interface OpenItem {
  id: string;
  kind: "schemas" | "purpose" | "label" | "reference" | "field-type";
  options: { value: unknown; title: string }[];
  /** The relation a `purpose` question is about. */
  resource?: ProposedResource;
}

export interface MappingProposal {
  connection: string;
  module: string;
  resources: ProposedResource[];
  /** The relations the project maps already. */
  mapped: string[];
  open: OpenItem[];
}

export interface AnalysisProgress {
  relations: number;
  described: number;
}

export interface AnalysisState {
  id: string;
  connection: string;
  status: "running" | "done" | "failed";
  progress: AnalysisProgress;
  proposal?: MappingProposal;
  error?: string;
}
