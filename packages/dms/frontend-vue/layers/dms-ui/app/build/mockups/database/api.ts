import { isObject, isString } from "#dms-core/app/utils/type-check";
import type { DatabaseEngine } from "./engines";
import type {
  AnalysisState,
  BuilderError,
  ConnectionWiring,
  DatabaseAccess,
  DatabaseConnection,
  MappedRelation,
  OpResult,
  ProjectConfigStep,
  ProjectModules,
  ProjectVariable,
} from "./types";

/** Where the dms-assistant builder module mounts its routes. */
const BUILDER_API = "/api/builder";

/**
 * The header the routes that take a connection URL answer only with: the
 * module refuses a request without it, whatever the session says.
 */
export const OWNER_UI_HEADERS = { "x-dms-ui-assistant": "1" } as const;

/** The body of the check route. */
interface CheckBody {
  engine: DatabaseEngine;
  url: string;
}

/** The body of the project route: the batch to apply, and the variables written into `.env`. */
interface ProjectBody {
  steps: ProjectConfigStep[];
  opts: { dryRun: boolean };
  variables: ProjectVariable[];
}

/** The body of the connection URL route. */
interface UrlBody {
  connection: string;
  url: string;
}

/** The body of the analyse route. */
interface AnalyseBody {
  connection: string;
  module: string;
  schemas?: string[];
}

/** What a POST to the builder routes sends. */
export type DatabaseRequestBody =
  CheckBody | ProjectBody | UrlBody | AnalyseBody;

/** What a request to the builder routes carries. */
export interface DatabaseFetchOptions {
  method: "GET" | "POST";
  query?: Record<string, string>;
  body?: DatabaseRequestBody;
  headers?: Record<string, string>;
}

/** `$authFetch`, as far as the database routes use it. */
export type DatabaseFetch = <T>(
  url: string,
  options: DatabaseFetchOptions,
) => Promise<T>;

/**
 * The typed client over the builder's database routes. A read answers its
 * value; a write answers the module's `OpResult`. Every POST carries
 * {@link OWNER_UI_HEADERS}. A request that fails rejects.
 */
export function createDatabaseApi(fetch: DatabaseFetch) {
  const get = <T>(path: string, query?: Record<string, string>) =>
    fetch<T>(`${BUILDER_API}${path}`, { method: "GET", query });
  const post = <T>(path: string, body: DatabaseRequestBody) =>
    fetch<T>(`${BUILDER_API}${path}`, {
      method: "POST",
      body,
      headers: OWNER_UI_HEADERS,
    });
  return {
    /** The catalog connections of the project; `[]` before one is connected. */
    connections: () => get<DatabaseConnection[]>("/database/connections"),
    /** Connects to the URL live and answers what its account may do, writing nothing. */
    check: (engine: DatabaseEngine, url: string) =>
      post<DatabaseAccess>("/database/connections/check", { engine, url }),
    /** The modules the project's configuration lists, and the drivers it can install. */
    project: () => get<ProjectModules>("/database/project"),
    /** Applies the steps; the variables' values go into `.env` first. */
    configure: (steps: ProjectConfigStep[], variables: ProjectVariable[]) =>
      post<OpResult<{ files: string[] }>>("/database/project", {
        steps,
        opts: { dryRun: false },
        variables,
      }),
    /** Writes the connection's new URL into `.env`. */
    setUrl: (connection: string, url: string) =>
      post<OpResult<{ variable: string }>>("/database/connection/url", {
        connection,
        url,
      }),
    analyse: (connection: string, module: string, schemas?: string[]) =>
      post<OpResult<AnalysisState>>("/database/analyse", {
        connection,
        module,
        schemas,
      }),
    /** The connection's latest analysis; one never analysed rejects with a 404. */
    latestAnalysis: (connection: string) =>
      get<OpResult<AnalysisState>>("/database/analysis", { connection }),
    /** What the configuration wired for the connection; one it does not declare rejects with a 404. */
    wiring: (connection: string) =>
      get<{ wiring: ConnectionWiring }>("/database/connection", {
        connection,
      }),
    /** The relations `module` maps from the connection, read back from its code and the catalog, never from rows. */
    mapping: (connection: string, module: string) =>
      get<OpResult<MappedRelation[]>>("/database/mapping", {
        connection,
        module,
      }),
    /** Whether the project's `.env` changed since the running project loaded it. */
    reloadDue: () => get<{ due: boolean }>("/database/reload"),
  };
}

export type DatabaseApi = ReturnType<typeof createDatabaseApi>;

/** What a request that failed was thrown as, which only a check of its shape tells. */
type Caught = Parameters<typeof isObject>[0];

/** The `message` a failed request's body carries, when it has one: the module's own words. */
export function failureMessage(error: Caught): string | undefined {
  if (!isObject(error) || !isObject(error.data)) return undefined;
  const { message } = error.data;
  return isString(message) && message !== "" ? message : undefined;
}

/** Whether a failed request was answered with the module's `not_found` code. */
export function isNotFound(error: Caught): boolean {
  return (
    isObject(error) && isObject(error.data) && error.data.code === "not_found"
  );
}

/** What a refused change says, in the module's own words. */
export function refusalText(error: BuilderError): string {
  switch (error.code) {
    case "invalid_config":
      return error.issues.map((issue) => issue.message).join("; ");
    case "typecheck_failed":
      return error.diagnostics
        .map((item) => `${item.file}:${item.line} ${item.message}`)
        .join("; ");
    case "unsupported":
      return error.detail;
    case "referential_integrity":
      return error.blockedBy.join(", ");
    default:
      return error.code;
  }
}
