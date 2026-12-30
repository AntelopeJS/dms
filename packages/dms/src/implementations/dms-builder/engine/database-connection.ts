import path from "node:path";
import {
  type ConnectionDetails,
  type ConnectionModule,
  type ConnectionWiring,
  type OpResult,
  type ProjectConfigResult,
} from "@antelopejs/interface-dms-builder";
import { Node, type ObjectLiteralExpression } from "ts-morph";
import { CATALOG_INTERFACE, DATABASE_INTERFACE } from "./interface-ids";
import { decoded, sameServer, userOf } from "./connection-server";
import { driverPackageSchemes } from "./driver-packages";
import { hasReadableHost, HOST_PROBLEM } from "./database-host";
import { databasePriority, defaultDatabaseProvider } from "./database-pin";
import { ownConnections } from "./own-connections";
import { dmsDatabaseIds } from "./dms-database";
import { recordedConnection } from "./mapped-modules";
import { loadsEnvFile } from "./project-env-loading";
import { findConfigFile } from "./modules";
import { invalidConfig } from "./ops";
import { resolveProjectRoot } from "./project";
import {
  type ConfigDraft,
  ENV_OVERRIDES,
  MODULES,
  objectAt,
  openDraft,
  propertyNamed,
  StepRefusal,
} from "./project-config";
import { literalString, propertyKey } from "./constant-value";
import {
  DATABASE_SOURCE_INTERFACES,
  mayNameSource,
  moduleEntries,
  readableOverrides,
  writtenModules,
} from "./project-config-readers";
import { configureProject } from "./project-config-ops";
import {
  EnvRefusal,
  envFileText,
  projectVariable,
  restoreProjectEnv,
  setProjectVariable,
} from "./project-env";
import { isScaffoldRefusal } from "./project-scaffold";

const URL_PATH = "config.url";
const PASSWORD_PARAMETER = "password";

function localPath(entry: ObjectLiteralExpression): string | undefined {
  const source = propertyNamed(entry, "source")?.getInitializer();
  if (
    !Node.isObjectLiteralExpression(source) ||
    literalString(propertyNamed(source, "type")?.getInitializer()) !== "local"
  ) {
    return undefined;
  }
  return literalString(propertyNamed(source, "path")?.getInitializer());
}

/**
 * The variables `envOverrides` maps into the driver's configuration, with the path each supplies;
 * none for one that supplies a list of paths.
 */
function variablesOf(
  draft: ConfigDraft,
  driver: string,
): Map<string, string | undefined> {
  const prefix = `${MODULES}.${driver}.`;
  const supplying = new Map<string, string | undefined>();
  for (const property of (
    objectAt(draft, [ENV_OVERRIDES])?.getProperties() ?? []
  ).filter(Node.isPropertyAssignment)) {
    const written = property.getInitializer();
    const target = literalString(written);
    const paths = Node.isArrayLiteralExpression(written)
      ? written.getElements().map(literalString)
      : [target];
    if (paths.some((supplied) => supplied?.startsWith(prefix))) {
      supplying.set(propertyKey(property.getNameNode()), target);
    }
  }
  return supplying;
}

function openConfig(): ConfigDraft | undefined {
  const configPath = findConfigFile();
  return configPath ? openDraft(configPath) : undefined;
}

/** Each local module the configuration names, by id, with its folder. */
export function localModuleFolders(): [string, string][] {
  const draft = openConfig();
  const root = resolveProjectRoot();
  return (draft ? moduleEntries(draft) : []).flatMap(([id, entry]) => {
    const local = localPath(entry);
    return local === undefined ? [] : [[id, path.resolve(root, local)]];
  });
}

/** The local modules that read `interface-database` through the driver, with the connection each records. */
function driverModules(
  entries: [string, ObjectLiteralExpression][],
  driver: string,
): (ConnectionModule & { recorded?: string })[] {
  const root = resolveProjectRoot();
  return entries
    .filter(([, entry]) =>
      readableOverrides(entry).some(
        (override) =>
          override.interface === DATABASE_INTERFACE &&
          override.id === undefined &&
          override.source === driver,
      ),
    )
    .flatMap(([id, entry]) => {
      const local = localPath(entry);
      return local
        ? [
            {
              id,
              path: local,
              recorded: recordedConnection(path.resolve(root, local)),
            },
          ]
        : [];
    });
}

/** The providers of `interface-database` the running project has, or none outside it. */
function databaseProviders(): string[] {
  try {
    return ownConnections(DATABASE_INTERFACE).flatMap((connection) =>
      connection.provider ? [connection.provider] : [],
    );
  } catch {
    return [];
  }
}

/**
 * Whether the driver is the connection's own: ranked below the project's own database, which a
 * module that does not pin `interface-database` keeps, and named by nothing the removal leaves. The
 * removal takes the connection's catalog bindings and its registration with dms-database.
 */
function ownsDriver(
  draft: ConfigDraft,
  wiring: { connection: string; driver: string; removed: Set<string> },
): boolean {
  const { connection, driver, removed } = wiring;
  const modules = writtenModules(draft);
  const registrars = dmsDatabaseIds(draft);
  const shared = modules
    .filter(([id]) => !removed.has(id) && id !== driver)
    .some(([id, entry]) =>
      mayNameSource(entry, driver, {
        ignored: (override) =>
          override.id === connection &&
          (override.interface === CATALOG_INTERFACE ||
            (override.interface === DATABASE_INTERFACE && registrars.has(id))),
        through: DATABASE_SOURCE_INTERFACES,
      }),
    );
  if (shared) {
    return false;
  }
  const priorityOf = (id: string) =>
    databasePriority(modules.find(([entryId]) => entryId === id)?.[1]);
  const priority = priorityOf(driver);
  if (priority === undefined) {
    return false;
  }
  if (priority < 0) {
    return true;
  }
  const providers = [...new Set(databaseProviders())];
  const projectDefault = defaultDatabaseProvider(providers, priorityOf);
  return (
    providers.includes(driver) &&
    projectDefault !== undefined &&
    projectDefault !== driver
  );
}

function wiringIn(
  draft: ConfigDraft,
  connection: string,
): ConnectionWiring | undefined {
  const entries = moduleEntries(draft);
  const driver = entries
    .flatMap(([, entry]) => readableOverrides(entry))
    .find(
      (override) =>
        override.interface === CATALOG_INTERFACE && override.id === connection,
    )?.source;
  if (!driver) {
    return undefined;
  }
  const reading = driverModules(entries, driver);
  const modules = reading
    .filter((module) => module.recorded === connection)
    .map(({ id, path: local }) => ({ id, path: local }));
  const unrecorded = reading
    .filter((module) => module.recorded === undefined)
    .map(({ id, path: local }) => ({ id, path: local }));
  const variables = variablesOf(draft, driver);
  return {
    connection,
    driver,
    modules,
    unrecorded,
    ownsDriver: ownsDriver(draft, {
      connection,
      driver,
      removed: new Set(modules.map((module) => module.id)),
    }),
    variable: [...variables].find(
      ([, target]) => target === `${MODULES}.${driver}.${URL_PATH}`,
    )?.[0],
    variables: [...variables.keys()],
  };
}

/** Whether `error` says why the configuration or a module folder cannot be read or changed. */
export function isConnectionRefusal(error: unknown): error is Error {
  return error instanceof StepRefusal || isScaffoldRefusal(error);
}

/** What the configuration wires for a connection, or nothing when no module declares it. */
export function connectionWiring(
  connection: string,
): ConnectionWiring | undefined {
  const draft = openConfig();
  return draft && wiringIn(draft, connection);
}

/**
 * The ids of the local modules bound to a connection's database: those whose record names it,
 * else those read through its driver that record none. None when the configuration cannot be read.
 */
export function boundModuleIds(connection: string): string[] {
  try {
    const wiring = connectionWiring(connection);
    if (!wiring) {
      return [];
    }
    const bound =
      wiring.modules.length > 0 ? wiring.modules : wiring.unrecorded;
    return bound.map((module) => module.id);
  } catch (error) {
    if (isConnectionRefusal(error)) {
      return [];
    }
    throw error;
  }
}

/** The sentence naming the modules bound to `connection`, for an answer that names a wrong one. */
export function boundModulesSentence(connection: string): string {
  const bound = boundModuleIds(connection);
  return bound.length === 0
    ? `no local module is bound to "${connection}" yet`
    : `the modules bound to "${connection}" are ${bound.join(", ")}`;
}

/**
 * What the variable supplying a connection's URL holds. It is `unset` when it is wired and holds no
 * URL, so a new one has nothing to keep.
 */
type UrlRead =
  | { kind: "url"; wiring: ConnectionWiring; url: URL }
  | { kind: "unset"; wiring: ConnectionWiring; message: string }
  | { kind: "refused"; message: string };

/** The start of a MongoDB URL that names several hosts, which `URL` does not parse: a comma after the user part. */
const SEVERAL_HOSTS = /^mongodb:\/\/[^/?]*,(?![^/?]*@)/;

function wiredUrl(
  connection: string,
  wiring: ConnectionWiring | undefined,
): UrlRead {
  if (!wiring?.variable) {
    return {
      kind: "refused",
      message: `the connection "${connection}" has no variable supplying its URL`,
    };
  }
  const { variable } = wiring;
  const value = projectVariable(variable);
  if (value === undefined) {
    return {
      kind: "unset",
      wiring,
      message: `${variable} is not set in the project's .env`,
    };
  }
  if (SEVERAL_HOSTS.test(value)) {
    return {
      kind: "refused",
      message: `${variable} names several hosts, which these details cannot hold: edit it in the project's .env`,
    };
  }
  try {
    return { kind: "url", wiring, url: new URL(value) };
  } catch {
    return {
      kind: "unset",
      wiring,
      message: `${variable} does not hold a URL`,
    };
  }
}

/** The URL schemes the connection's driver reads, when its entry names a driver the builder knows. */
function driverSchemes(
  wiring: ConnectionWiring,
): readonly string[] | undefined {
  const draft = openConfig();
  const entry =
    draft && moduleEntries(draft).find(([id]) => id === wiring.driver)?.[1];
  const source = entry && propertyNamed(entry, "source")?.getInitializer();
  const name = Node.isObjectLiteralExpression(source)
    ? literalString(propertyNamed(source, "package")?.getInitializer())
    : undefined;
  return name === undefined ? undefined : driverPackageSchemes(name);
}

function connectionUrl(connection: string): UrlRead {
  try {
    return wiredUrl(connection, connectionWiring(connection));
  } catch (error) {
    if (isConnectionRefusal(error)) {
      return { kind: "refused", message: error.message };
    }
    throw error;
  }
}

/** A database name as the driver reads it from the URL's path, with `decodeURI`. */
function decodedPath(text: string): string {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
}

/** The parameters a driver reads a password, a passphrase or a token from, `password` among them. */
const SECRET_PARAMETER = /passw(?:or)?d|passphrase|pwd|secret|token/i;

/** A credential among the properties of MongoDB's `authMechanismProperties`. */
const SECRET_PROPERTY = /token/i;

/** A client's private key among the TLS options `mysql2` reads as JSON from its `ssl` parameter. */
const SECRET_TLS_OPTION = /"(?:key|pfx|passphrase)"/;

function isSecretParameter([name, value]: readonly [string, string]): boolean {
  return (
    SECRET_PARAMETER.test(name) ||
    (name === "ssl" && SECRET_TLS_OPTION.test(value)) ||
    (name.toLowerCase() === "authmechanismproperties" &&
      SECRET_PROPERTY.test(value))
  );
}

/** A connection's details from the URL in `.env`, the password and every other secret left out. */
export function connectionDetails(
  wiring: ConnectionWiring,
): OpResult<ConnectionDetails> {
  const read = wiredUrl(wiring.connection, wiring);
  if (read.kind !== "url") {
    return invalidConfig<ConnectionDetails>(read.message);
  }
  const { url } = read;
  const options = Object.fromEntries(
    [...url.searchParams].filter((entry) => !isSecretParameter(entry)),
  );
  return {
    ok: true,
    data: {
      scheme: url.protocol.replace(/:$/, ""),
      host: decoded(url.hostname),
      port: url.port,
      database: decodedPath(url.pathname.replace(/^\//, "")),
      user: decoded(url.username),
      hasPassword: savedPassword(url) !== undefined,
      options,
    },
    changes: [],
  };
}

/** The password a URL carries, as the `password` parameter the driver reads first, or in its user part. */
function savedPassword(url: URL): string | undefined {
  return url.searchParams.get(PASSWORD_PARAMETER) || url.password || undefined;
}

/** `next` with the saved password, where the driver reads it in `saved`: the parameter first. */
function keepPassword(saved: URL, next: URL): void {
  const parameter = saved.searchParams.get(PASSWORD_PARAMETER);
  if (parameter) {
    next.searchParams.set(PASSWORD_PARAMETER, parameter);
    return;
  }
  next.password = saved.password;
}

/**
 * The secret parameters of `saved` that `next` leaves out, but the password, which
 * {@link keepPassword} keeps: {@link connectionDetails} answers none, so `next` cannot repeat them.
 */
function droppedSecrets(saved: URL, next: URL): [string, string][] {
  return [...saved.searchParams].filter(
    (entry) =>
      entry[0] !== PASSWORD_PARAMETER &&
      entry[1] !== "" &&
      isSecretParameter(entry) &&
      !next.searchParams.has(entry[0]),
  );
}

/** The scheme a driver reads `protocol` as: PostgreSQL's has two names. */
function readScheme(protocol: string): string {
  return protocol === "postgresql:" ? "postgres:" : protocol;
}

/**
 * Writes a connection's new URL into `.env`. A URL with no password keeps the current one while it
 * reaches the same host, port and user, so the password never has to travel back to change something
 * else, and never follows the connection to another server. The URL's other secret parameters are
 * kept the same way. A variable that is not set, or holds no URL, gets the new one as it is. Takes
 * effect on the next restart.
 */
export function setConnectionUrl(
  connection: string,
  value: string,
): OpResult<{ variable: string }> {
  const read = connectionUrl(connection);
  if (read.kind === "refused") {
    return invalidConfig<{ variable: string }>(read.message);
  }
  let next: URL;
  try {
    next = new URL(value);
  } catch {
    return invalidConfig<{ variable: string }>(
      "the new details do not make a URL",
    );
  }
  const schemes =
    read.kind === "url" ? [read.url.protocol] : driverSchemes(read.wiring);
  if (schemes && !schemes.map(readScheme).includes(readScheme(next.protocol))) {
    return invalidConfig<{ variable: string }>(
      `the connection reads ${schemes.map((scheme) => scheme.replace(/:$/, "")).join(" or ")} URLs`,
    );
  }
  if (!hasReadableHost(next.href)) {
    return invalidConfig<{ variable: string }>(HOST_PROBLEM);
  }
  if (read.kind === "unset") {
    return writeConnectionUrl(read.wiring, next.href);
  }
  if (
    savedPassword(next) === undefined &&
    userOf(next) !== "" &&
    savedPassword(read.url) !== undefined
  ) {
    if (!sameServer(read.url, next)) {
      return invalidConfig<{ variable: string }>(
        "the password is kept only for the same host, port and user: enter the password for the new ones",
      );
    }
    keepPassword(read.url, next);
  }
  const dropped = droppedSecrets(read.url, next);
  if (dropped.length > 0 && !sameServer(read.url, next)) {
    return invalidConfig<{ variable: string }>(
      `${dropped.map(([name]) => name).join(", ")} is kept only for the same host, port and user: give it in the URL for the new ones, empty to drop it`,
    );
  }
  for (const [name, secret] of dropped) next.searchParams.set(name, secret);
  return writeConnectionUrl(read.wiring, next.href);
}

/**
 * Writes the URL into `.env` and, when the configuration does not load `.env` yet, the code that
 * does. When that write fails, `.env` goes back to what it held.
 */
function writeConnectionUrl(
  wiring: ConnectionWiring,
  url: string,
): OpResult<{ variable: string }> {
  const variable = wiring.variable ?? "";
  const loading = loadsEnvAlready();
  if (!loading.ok) {
    return loading;
  }
  const before = envFileText();
  try {
    setProjectVariable(variable, url);
  } catch (error) {
    if (error instanceof EnvRefusal) {
      return invalidConfig<{ variable: string }>(error.message);
    }
    throw error;
  }
  if (loading.data) {
    return { ok: true, data: { variable }, changes: [] };
  }
  let configured: OpResult<ProjectConfigResult>;
  try {
    configured = configureProject([
      {
        op: "ConfigureModule",
        id: wiring.driver,
        entry: { env: { url: variable } },
      },
    ]);
  } catch (error) {
    restoreProjectEnv(before);
    throw error;
  }
  if (!configured.ok) {
    restoreProjectEnv(before);
    return configured;
  }
  return { ok: true, data: { variable }, changes: configured.changes };
}

/** Runs a read of the configuration, answering a refusal it throws as `invalid_config`. */
export function readingConfig<T>(read: () => OpResult<T>): OpResult<T> {
  try {
    return read();
  } catch (error) {
    if (isConnectionRefusal(error)) {
      return invalidConfig<T>(error.message);
    }
    throw error;
  }
}

/**
 * Whether the configuration loads `.env` already. One that does not, from a project connected
 * before the builder wrote that code, gets it with the new URL, which would otherwise never reach
 * it; one that does is not written, so the project is not restarted.
 */
function loadsEnvAlready(): OpResult<boolean> {
  return readingConfig(() => {
    const draft = openConfig();
    return { ok: true, data: !draft || loadsEnvFile(draft.file), changes: [] };
  });
}
