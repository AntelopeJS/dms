import { ENGINES, type DatabaseEngine } from "./engines";

/** Its host is a DNS name whose SRV records list the servers, so its URL holds no port. */
const SRV_SCHEME = "mongodb+srv:";
const SSL_PARAMETER = "sslmode";
const SSL_DEFAULT_MODE = "require";
/** The `sslmode` values the SSL switch stands for; a strict one, or any other, is kept as it is. */
const SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);
const STRICT_SSL_MODES = new Set(["verify-ca", "verify-full"]);
const SOCKET_DIRECTORY = /^\//;
const IPV6 = /^[0-9a-f.]*:[0-9a-f.]*:[0-9a-f:.]*$/i;
const BRACKETED_IPV6 = /^\[[0-9a-f:.]+\]$/i;
const HOST_NAME = /^[\w.~-]+$/;
const PORT = /^\d{1,5}$/;
/** What a URL holds between its scheme and its path: the user, the password and the hosts. */
const AUTHORITY = /^[^:]+:\/\/([^/?#]*)/;
/** The characters a database name cannot hold: the driver reads the name with `decodeURI`, which keeps them encoded. */
const UNWRITABLE_DATABASE = /[?#]/;

/** URL parameters, in the order written: one may be repeated, as `readPreferenceTags` is. */
type UrlOptions = readonly (readonly [name: string, value: string])[];

/** How to reach a database, field by field. `options` holds the URL parameters no field covers. */
export interface ConnectionFields {
  host: string;
  /** Empty, and never written, in an SRV URL. */
  port: string;
  srv: boolean;
  database: string;
  user: string;
  password: string;
  ssl: boolean;
  options: UrlOptions;
}

/** Why a typed URL cannot be connected, before anything is sent. */
export type UrlProblem =
  | { kind: "unreadable" }
  | { kind: "several-hosts" }
  | { kind: "no-database" }
  | { kind: "no-name" }
  | { kind: "missing"; field: "host" | "user" }
  | { kind: "host" }
  | { kind: "port" }
  | { kind: "database" };

/** A URL that passed the checks: the engine, the fields it holds, and the connection id its database names. */
export interface ConnectTarget {
  engine: DatabaseEngine;
  fields: ConnectionFields;
  /** The connection's id: the database name in lower case without accents, words joined by dashes. */
  connection: string;
}

/** The connection's id: the name in lower case without accents, words joined by dashes. */
export function connectionId(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function sslFromMode(
  mode: string | undefined,
): Pick<ConnectionFields, "ssl" | "options"> {
  if (mode === undefined) return { ssl: false, options: [] };
  if (!SSL_MODES.has(mode)) {
    return { ssl: false, options: [[SSL_PARAMETER, mode]] };
  }
  return {
    ssl: true,
    options: STRICT_SSL_MODES.has(mode) ? [[SSL_PARAMETER, mode]] : [],
  };
}

/** The last `sslmode` of the parameters, which wins, and every other parameter. */
function splitSslMode(options: UrlOptions) {
  const isMode = ([name]: UrlOptions[number]) => name === SSL_PARAMETER;
  return {
    mode: options.filter(isMode).at(-1)?.[1],
    others: options.filter((option) => !isMode(option)),
  };
}

/** The fields a typed URL holds. Throws when it is not a URL of this engine. */
function parseConnectionUrl(
  engine: DatabaseEngine,
  text: string,
): ConnectionFields {
  const url = new URL(text.trim());
  if (!ENGINES[engine].schemes.includes(url.protocol)) {
    throw new Error("Not a URL of this engine");
  }
  const { mode, others } = splitSslMode([...url.searchParams]);
  const ssl = sslFromMode(mode);
  const srv = url.protocol === SRV_SCHEME;
  return {
    host: decodeURIComponent(url.hostname),
    port: srv ? "" : url.port || ENGINES[engine].port,
    srv,
    database: decodeURI(url.pathname.replace(/^\//, "")),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: ssl.ssl,
    options: [...others, ...ssl.options],
  };
}

/** Whether `text` is a URL of this engine that names several hosts, which `URL` cannot read once they have ports. */
function hasSeveralHosts(engine: DatabaseEngine, text: string): boolean {
  const scheme = text.slice(0, text.indexOf(":") + 1).toLowerCase();
  const hosts = AUTHORITY.exec(text)?.[1]?.split("@").at(-1) ?? "";
  return ENGINES[engine].schemes.includes(scheme) && hosts.includes(",");
}

function problemOf(fields: ConnectionFields): UrlProblem | undefined {
  const host = fields.host.trim();
  const isWritten = [SOCKET_DIRECTORY, IPV6, BRACKETED_IPV6, HOST_NAME].some(
    (pattern) => pattern.test(host),
  );
  if (host === "") return { kind: "missing", field: "host" };
  if (!isWritten) return { kind: "host" };
  if (fields.port.trim() && !PORT.test(fields.port.trim())) {
    return { kind: "port" };
  }
  if (UNWRITABLE_DATABASE.test(fields.database)) return { kind: "database" };
  if (fields.user === "") return { kind: "missing", field: "user" };
  return undefined;
}

/**
 * Checks a typed URL as the engine's connect form does: a URL of this
 * engine, naming a database to call the connection after, with one host a
 * driver reads, a port and a database name it can write back, and a user.
 */
export function connectTarget(
  engine: DatabaseEngine,
  url: string,
): ConnectTarget | UrlProblem {
  if (hasSeveralHosts(engine, url.trim())) return { kind: "several-hosts" };
  let fields: ConnectionFields;
  try {
    fields = parseConnectionUrl(engine, url);
  } catch {
    return { kind: "unreadable" };
  }
  if (fields.database.trim() === "") return { kind: "no-database" };
  const connection = connectionId(fields.database);
  if (connection === "") return { kind: "no-name" };
  return problemOf(fields) ?? { engine, fields, connection };
}

/** Whether `answer` is a {@link ConnectTarget}, not a {@link UrlProblem}. */
export function isConnectTarget(
  answer: ConnectTarget | UrlProblem,
): answer is ConnectTarget {
  return "fields" in answer;
}

function hostText(host: string): string {
  const trimmed = host.trim();
  if (SOCKET_DIRECTORY.test(trimmed)) return encodeURIComponent(trimmed);
  return IPV6.test(trimmed) ? `[${trimmed}]` : trimmed;
}

function credentials(fields: ConnectionFields): string {
  if (!fields.user) return "";
  const password = fields.password
    ? `:${encodeURIComponent(fields.password)}`
    : "";
  return `${encodeURIComponent(fields.user)}${password}@`;
}

function parameters(fields: ConnectionFields): string {
  const { mode, others } = splitSslMode(fields.options);
  const kept =
    mode !== undefined && SSL_MODES.has(mode) === fields.ssl ? mode : undefined;
  const sslMode = fields.ssl ? (kept ?? SSL_DEFAULT_MODE) : kept;
  const query = new URLSearchParams(
    others.map(([name, value]) => [name, value]),
  );
  if (sslMode !== undefined) query.append(SSL_PARAMETER, sslMode);
  return query.size > 0 ? `?${query}` : "";
}

/** The URL the fields describe, the value written into `.env`: an SRV one, or one with the engine's first scheme. */
export function connectionUrl(
  engine: DatabaseEngine,
  fields: ConnectionFields,
): string {
  const scheme = fields.srv ? SRV_SCHEME : ENGINES[engine].schemes[0];
  const port =
    !fields.srv && fields.port.trim() ? `:${fields.port.trim()}` : "";
  return `${scheme}//${credentials(fields)}${hostText(fields.host)}${port}/${encodeURI(fields.database)}${parameters(fields)}`;
}
