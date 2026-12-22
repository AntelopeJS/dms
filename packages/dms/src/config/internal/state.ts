import path from "node:path";
import { z } from "zod";
import type { HtmlRenderConfig } from "@antelopejs/interface-dms/html-render";
import { defu } from "defu";
import type { RealtimeConfig } from "../../types";
import {
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_HOUR,
  MILLISECONDS_PER_MINUTE,
  MILLISECONDS_PER_SECOND,
} from "@antelopejs/interface-dms/utils/internal/time";
import type { DmsAiConfig } from "./ai-config";

export interface OAuthProviderCredentials {
  clientId: string;
  clientSecret: string;
  /**
   * Overrides the provider's default scopes. Only widen them when the instance
   * genuinely needs more than an identity.
   */
  scopes?: string[];
}

export interface OAuthConfig {
  /**
   * Credentials per provider id. A provider without credentials stays
   * disabled and is never offered on the auth screens.
   */
  providers?: Partial<Record<string, OAuthProviderCredentials>>;
  /**
   * Allows an unknown provider identity to create a user. Off by default:
   * instances where registration is invite-only must opt in before OAuth
   * becomes a signup entry point.
   */
  allowAccountCreation?: boolean;
  /**
   * Binds a provider identity to the existing account carrying the same
   * e-mail, provided the provider marks it verified and the local account is
   * validated. Turn off to require linking from an already authenticated
   * session.
   */
  linkByVerifiedEmail?: boolean;
  /**
   * Public origin the provider redirects back to. Defaults to `clientBaseUrl`;
   * set it when the browser-facing origin differs from the configured one.
   */
  callbackBaseUrl?: string;
}

/** Where the "New sign-in" alert reads the country a sign-in came from. */
export interface SignInCountryConfig {
  /**
   * Request header the reverse proxy fills with the client's ISO 3166-1
   * alpha-2 country code. Defaults to `CF-IPCountry`, the header Cloudflare
   * sets, when no `database` is configured; `false` stops reading one. Any caller can write a header, so the
   * proxy must overwrite it on every request. Wins over the database lookup.
   */
  header?: string | false;
  /**
   * Path of a MaxMind-format country database (`.mmdb`), supplied by the
   * operator, the client address is looked up in when the header gives
   * nothing. Unset by default: the package ships no database.
   */
  database?: string;
}

export interface AuthConfig {
  jwtSecret: string;
  emailValidationTokenLifetime: number;
  passwordRecoverTokenLifetime: number;
  accessTokenLifetime: number;
  refreshTokenLifetime: number;
  userSensitiveKeys: string[];
  mustValidateEmail: boolean;
  oauth?: OAuthConfig;
  /**
   * Number of reverse proxies in front of the DMS API that append to
   * `x-forwarded-for`; the address recorded on a session (Profile › Sessions,
   * sign-in notices) is the one the outermost of them saw. `0`, the default,
   * records the socket peer and ignores the header, which any caller can
   * write.
   *
   * Count every hop between the browser and the API: the frontend server
   * relays the auth routes to the API and sets `x-forwarded-for` to the
   * client it resolved, so it is one hop, plus each proxy on its way to the
   * API (a CDN and an ingress when it reaches the API by its public URL).
   * Too low records a proxy address; too high trusts a client-supplied entry.
   */
  trustedProxies?: number;
  /**
   * Header the hosting platform overwrites on every request with the client's
   * address, such as `X-Client-IP` on AntelopeJS Cloud. When set, it gives the
   * client address and `trustedProxies` is not used: a request without a
   * valid address in it falls back to the socket peer. Set it only when the
   * platform guarantees that nothing but its gateway and the frontend server
   * reaches the API, since any other caller could write the header.
   */
  clientIpHeader?: string;
  /**
   * The country of a sign-in joins its device in the "New sign-in" check: the
   * same browser and system signing in from another country is a new sign-in.
   * Without a country (no header, no database entry for the address), the
   * device alone decides.
   */
  signInCountry?: SignInCountryConfig;
}

export interface DmsMetaConfig {
  title?: string;
  description?: string;
}

export interface UploadsConfig {
  /**
   * Maximum size in bytes accepted by the presign endpoint. `0` (or less)
   * disables the cap entirely — the opt-out for deployments that legitimately
   * upload files larger than the default.
   */
  maxSize: number;
  /**
   * Optional global mimetype allowlist enforced at presign time (exact match).
   * Empty means no global mimetype restriction; when set, mimetypes not in the
   * list (including the empty mimetype of unknown-extension files) are rejected.
   * Per-field allowed mimetypes remain enforced at record-save time regardless.
   */
  allowedMimetypes: string[];
}

/**
 * How an unauthenticated caller of the layer endpoints is treated **on an
 * instance that configures no `bootstrapSecret`**.
 *
 * `warn` still serves them, minus every secret-bearing field, and logs once
 * per route. `enforce` refuses them outright, closing the routes to everyone
 * since nothing can authenticate.
 *
 * It has no say once a `bootstrapSecret` is configured: that alone refuses
 * unauthenticated callers.
 */
export type BootstrapEnforcement = "warn" | "enforce";

export interface FrontendConfig {
  /**
   * Credential the frontend tool presents on `GET /dms/frontend` (read by
   * `ajs dms dev`) and `POST /dms/frontend/ready` (sent by a frontend server
   * once it serves).
   *
   * Deliberately independent of `auth.jwtSecret` rather than derived from it:
   * this value lives on the frontend server, so it must not be a function of the
   * secret that signs session tokens, and it must be rotatable without
   * invalidating every session. Left unset in development, an ephemeral
   * per-process value is generated and published to the project's
   * `.antelope/dms-dev.json` for the local build tool to pick up.
   */
  bootstrapSecret?: string;
  /**
   * Only consulted when no {@link FrontendConfig.bootstrapSecret} is
   * configured. Defaults to `warn`.
   */
  requireBootstrap?: BootstrapEnforcement;
}

/**
 * The module store. Owners change modules from the Modules page in development
 * only; production, where a new module also needs a frontend rebuild, lists
 * them read-only and loads what antelope.config.ts declares.
 */
export interface StoreConfig {
  /**
   * Remote catalog of official modules, a JSON document shaped like the
   * bundled `data/module-store/catalog.json`. The bundled catalog is used when
   * unset or when the URL cannot be read.
   */
  catalogUrl?: string;
}

/**
 * Public login defaults delivered in HTML and browser configuration.
 * Use only intentionally public demo credentials, never deployment secrets.
 */
export interface LoginPrefillConfig {
  email: string;
  password: string;
}

/**
 * How replicas share the default tenant's first provisioning. Replicas compare
 * no clocks: a holder is judged stopped when its token stays unchanged for
 * `staleAfterMs` of the observer's own time.
 */
export interface ProvisioningLeaseConfig {
  /** How often the holder replaces its token. Well below `staleAfterMs`. */
  renewEveryMs: number;
  /** How long an unchanged token must be observed before a takeover. */
  staleAfterMs: number;
  /** How often a waiting replica reads the lease. */
  pollEveryMs: number;
}

/**
 * When the DMS runs again the `Hook.USER_DELETED` handlers that failed for a
 * deleted account.
 */
export interface UserErasureConfig {
  /** How often each instance looks for a handler to run again. */
  pollEveryMs: number;
  /** The wait after the first failure. Each later one doubles it. */
  firstRetryMs: number;
  /** The longest wait between two tries. */
  maxRetryMs: number;
  /** How long after an instance stopped another one takes its work over. */
  holdMs: number;
  /**
   * How long after the deletion the handler of a module that is no longer
   * installed is waited for, before the DMS gives up and forgets the member.
   */
  missingModuleMs: number;
}

/**
 * The MCP server a coding agent started in the project reaches through a
 * stdio bridge: Claude Code launches it from the project's `.mcp.json`,
 * Codex from a server its `config.toml` declares.
 */
export interface McpConfig {
  /**
   * Serves the MCP route and writes the bridge files. Defaults to the
   * runtime's development mode (`ajs project dev`). `true` serves it in any
   * mode, `false` turns it off in development too.
   */
  enabled?: boolean;
  /**
   * The tools a session may list and call. `safe` serves only the tools that
   * read the project or edit it through the builder; `full`, the default, also
   * serves the tools that change the project's configuration or delete a
   * resource's data. The server enforces it, whatever the client allows.
   */
  access?: "safe" | "full";
  /**
   * Adds the `dms` server to the project's `.mcp.json` when the entry is
   * missing. Defaults to `true`; `false` leaves the file alone.
   */
  mcpJson?: boolean;
  /**
   * Adds the `dms` server to the project's `.codex/config.toml` when no `dms`
   * server is declared there. Defaults to `true`; `false` leaves the file alone.
   */
  codexConfig?: boolean;
  /**
   * The origin the bridge sends its requests and its per-start credential to,
   * on the machine that runs the backend. Set it to
   * `${@api.API_LOCAL_BASE_URL}`, the api module's same-host origin.
   * When unset, the bridge uses `apiBaseUrl` if its host is loopback. Any
   * other host is refused, so the credential never leaves the machine, and
   * the bridge is not written.
   */
  backendUrl?: string;
  /**
   * The public URL agents reach `/dms/mcp` on, without a trailing slash:
   * the OAuth issuer of `/dms/mcp` and the start of its canonical URI and of
   * every URL its OAuth metadata names. Defaults to `apiBaseUrl`. Set it when
   * `apiBaseUrl` is an origin that does not relay an agent's bearer to the
   * backend, such as the dashboard's dev server, or to the dashboard's
   * origin when only the dashboard is public and its server relays the
   * agent's bearer to `/dms/mcp` and the `/.well-known/oauth-*` documents.
   */
  publicUrl?: string;
}

/**
 * The builder engine, which edits the pages, blocks, resources and queries of
 * the project's sources through `@antelopejs/interface-dms-builder`.
 */
export interface BuilderConfig {
  /**
   * Forces the builder on or off. Unset, it follows the project's development
   * mode: on under `ajs project run` (with or without `-w`), off under
   * `ajs project start`, which runs a build. `NODE_ENV` is not consulted:
   * nothing sets it on the way to `ajs project start`. Turn it on in a running
   * deployment only deliberately, since the builder rewrites TypeScript sources
   * that exist only in a development checkout.
   */
  enabled?: boolean;
  /**
   * Absolute path to the app source root where page files live. A relative
   * path resolves against the working directory, which is also the default.
   */
  projectRoot?: string;
}

/**
 * The `htmlRender` block. Without `renderEndpoint`, `GenerateHtml` posts to
 * the dashboard's `/api/html/render`, under `getClientBaseUrl()`. A render
 * that takes longer than `renderTimeout` milliseconds (default 10 seconds)
 * fails.
 */
export type DmsHtmlRenderConfig = Omit<HtmlRenderConfig, "renderEndpoint"> &
  Partial<Pick<HtmlRenderConfig, "renderEndpoint">> & {
    renderTimeout?: number;
  };

/** The record-level audit trail. */
export interface AuditConfig {
  /** How many days an audit event is kept before the nightly purge of the event store deletes it. Defaults to 365. */
  retentionDays?: number;
}

export interface Config {
  auth?: AuthConfig;
  htmlRender?: DmsHtmlRenderConfig;
  homepage?: string;
  /**
   * The ISO 4217 code of the currency the dashboard writes an amount in when
   * a block names none (`"USD"`). A block's own `currencyCode` and a value's
   * own `currency` win. The one for the whole project, not per workspace.
   * Unset, amounts are in `"EUR"`.
   *
   * The start is refused on a code `Intl.NumberFormat` rejects.
   */
  currency?: string;
  /** Prefills the login form once without submitting or enabling keep-login. */
  loginPrefill?: LoginPrefillConfig;
  apiBaseUrl?: string;
  clientBaseUrl?: string;
  realtime?: RealtimeConfig;
  meta?: DmsMetaConfig;
  uploads?: Partial<UploadsConfig>;
  frontend?: FrontendConfig;
  store?: StoreConfig;
  /**
   * Serves `/dms-preview`, a public hidden page rendering any tree of
   * registered blocks it is handed, for documentation sites to embed. On in
   * development; elsewhere, requires `true` or `DMS_DOCS_PREVIEW=1`.
   * `false` does not override development mode or the environment opt-in.
   */
  docsPreview?: boolean;
  provisioningLease?: Partial<ProvisioningLeaseConfig>;
  userErasure?: Partial<UserErasureConfig>;
  mcp?: McpConfig;
  ai?: DmsAiConfig;
  builder?: BuilderConfig;
  audit?: AuditConfig;
}

const REFRESH_TOKEN_LIFETIME_DAYS = 30;
export const DEFAULT_ACCESS_TOKEN_LIFETIME = MILLISECONDS_PER_HOUR;

let globalAuthConfig: AuthConfig = {
  jwtSecret: "",
  emailValidationTokenLifetime: MILLISECONDS_PER_DAY,
  passwordRecoverTokenLifetime: MILLISECONDS_PER_DAY,
  accessTokenLifetime: DEFAULT_ACCESS_TOKEN_LIFETIME,
  refreshTokenLifetime: REFRESH_TOKEN_LIFETIME_DAYS * MILLISECONDS_PER_DAY,
  userSensitiveKeys: [],
  mustValidateEmail: false,
};

const SERVICE_TOKEN_LIFETIME_MINUTES = 5;

let globalHtmlRenderConfig: DmsHtmlRenderConfig = {
  serviceSecret: "dev",
  serviceTokenLifetime:
    SERVICE_TOKEN_LIFETIME_MINUTES * MILLISECONDS_PER_MINUTE,
};

const HTML_RENDER_PATH = "/api/html/render";
const DEFAULT_HTML_RENDER_TIMEOUT_MS = 10_000;

const BYTES_IN_KILOBYTE = 1024;
const KILOBYTES_IN_MEGABYTE = 1024;
const DEFAULT_MAX_UPLOAD_MEGABYTES = 100;
export const DEFAULT_MAX_UPLOAD_SIZE =
  DEFAULT_MAX_UPLOAD_MEGABYTES * KILOBYTES_IN_MEGABYTE * BYTES_IN_KILOBYTE;

let globalUploadsConfig: UploadsConfig = {
  maxSize: DEFAULT_MAX_UPLOAD_SIZE,
  allowedMimetypes: [],
};

let globalFrontendConfig: FrontendConfig = {
  requireBootstrap: "warn",
};

export const DEFAULT_CLIENT_BASE_URL = "http://localhost:3001";
export const DEFAULT_API_BASE_URL = "http://127.0.0.1:5010";
const DEFAULT_HOMEPAGE = "/";

/** The address the dashboard opens on: `homepage`, else `/`. */
export function homepageOf(config: Config): string {
  return config.homepage ?? DEFAULT_HOMEPAGE;
}

let globalConfig: Config = {
  clientBaseUrl: DEFAULT_CLIENT_BASE_URL,
  apiBaseUrl: DEFAULT_API_BASE_URL,
};

let devClientBaseUrl: string | undefined;
let devApiBaseUrl: string | undefined;

export function getConfig(): Config {
  return globalConfig;
}

const DEFAULT_AUDIT_RETENTION_DAYS = 365;
const RETENTION_DAYS = z.number().positive().finite();

/**
 * Refuses an `audit.retentionDays` that is set but not a positive number of
 * days, so a misconfigured retention stops the start instead of falling back.
 *
 * @throws Error naming the configured value
 */
export function assertAuditConfig(config: Config): void {
  const days = config.audit?.retentionDays;
  if (days === undefined || RETENTION_DAYS.safeParse(days).success) return;
  throw new Error(
    `[DMS] audit.retentionDays must be a positive number of days, not ${JSON.stringify(days)}.`,
  );
}

/** How many days audit events are kept. */
export function getAuditRetentionDays(): number {
  const days = RETENTION_DAYS.safeParse(globalConfig.audit?.retentionDays);
  return days.data ?? DEFAULT_AUDIT_RETENTION_DAYS;
}

const DEFAULT_PROVISIONING_LEASE: ProvisioningLeaseConfig = {
  renewEveryMs: 10 * MILLISECONDS_PER_SECOND,
  staleAfterMs: MILLISECONDS_PER_MINUTE,
  pollEveryMs: 5 * MILLISECONDS_PER_SECOND,
};

export function getProvisioningLeaseConfig(): ProvisioningLeaseConfig {
  return { ...DEFAULT_PROVISIONING_LEASE, ...globalConfig.provisioningLease };
}

const MISSING_MODULE_DAYS = 30;

const DEFAULT_USER_ERASURE: UserErasureConfig = {
  pollEveryMs: MILLISECONDS_PER_MINUTE,
  firstRetryMs: MILLISECONDS_PER_MINUTE,
  maxRetryMs: MILLISECONDS_PER_HOUR,
  holdMs: 2 * MILLISECONDS_PER_MINUTE,
  missingModuleMs: MISSING_MODULE_DAYS * MILLISECONDS_PER_DAY,
};

export function getUserErasureConfig(): UserErasureConfig {
  return { ...DEFAULT_USER_ERASURE, ...globalConfig.userErasure };
}

/** `undefined` drops the dev override, back to the configured origin. */
export function setDevClientBaseUrl(url: string | undefined): void {
  devClientBaseUrl = url;
}

export function getClientBaseUrl(): string | undefined {
  return devClientBaseUrl ?? globalConfig.clientBaseUrl;
}

/** `undefined` drops the dev override, back to the configured origin. */
export function setDevApiBaseUrl(url: string | undefined): void {
  devApiBaseUrl = url;
}

export function getApiBaseUrl(): string | undefined {
  return devApiBaseUrl ?? globalConfig.apiBaseUrl;
}

const DOCS_PREVIEW_ENV = "DMS_DOCS_PREVIEW";
const DOCS_PREVIEW_ENV_ENABLED = "1";

/** Whether `/dms-preview` is served, `dev` being the runtime's mode. */
export function isDocsPreviewEnabled(dev = false): boolean {
  return (
    dev ||
    globalConfig.docsPreview === true ||
    process.env[DOCS_PREVIEW_ENV] === DOCS_PREVIEW_ENV_ENABLED
  );
}

export function getBuilderConfig(): BuilderConfig {
  return globalConfig.builder ?? {};
}

/** The root of the project the builder reads and writes: `builder.projectRoot`, against the working directory, or the working directory. */
export function resolveProjectRoot(): string {
  const configured = getBuilderConfig().projectRoot;
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  return process.cwd();
}

let projectPath: string | undefined;

/**
 * Records the AntelopeJS project folder, where the dashboard reads `design/`
 * and `mockups/`, so the backend reads and writes the same folders;
 * `undefined` clears it.
 *
 * @param folder `GetRuntimeInfo().projectPath`
 */
export function recordProjectPath(folder: string | undefined): void {
  projectPath = folder;
}

/** The folder {@link recordProjectPath} recorded, or {@link resolveProjectRoot} before that. */
export function resolveProjectPath(): string {
  return projectPath ?? resolveProjectRoot();
}

/** Replaces the whole `builder` configuration; `undefined` clears it. */
export function setBuilderConfig(config: BuilderConfig | undefined): void {
  globalConfig = { ...globalConfig, builder: config };
}

/** What every builder call rejects with when this environment does not serve the builder. */
export const BUILDER_DISABLED_MESSAGE =
  "The DMS builder is not enabled in this environment. Set builder.enabled to true in the dms module's config, or leave it unset and run the project with ajs project dev.";

/** Whether the builder engine is served, `dev` being the runtime's mode. */
export function isBuilderEnabled(dev = false): boolean {
  return globalConfig.builder?.enabled ?? dev;
}

export function getAuthConfig(): AuthConfig {
  return globalAuthConfig;
}

export function getHtmlRenderConfig(): DmsHtmlRenderConfig {
  return globalHtmlRenderConfig;
}

/**
 * Where `GenerateHtml` posts: the configured `htmlRender.renderEndpoint`,
 * else `/api/html/render` on the dashboard's current origin.
 */
export function getHtmlRenderEndpoint(): string | undefined {
  const configured = globalHtmlRenderConfig.renderEndpoint;
  if (configured) return configured;
  const clientBaseUrl = getClientBaseUrl();
  return clientBaseUrl && new URL(HTML_RENDER_PATH, clientBaseUrl).href;
}

export function getHtmlRenderTimeout(): number {
  return globalHtmlRenderConfig.renderTimeout ?? DEFAULT_HTML_RENDER_TIMEOUT_MS;
}

export function getUploadsConfig(): UploadsConfig {
  return globalUploadsConfig;
}

export function getFrontendConfig(): FrontendConfig {
  return globalFrontendConfig;
}

export function getStoreConfig(): StoreConfig {
  return globalConfig.store ?? {};
}

/**
 * Merges the module configuration over the built-in defaults. Called once by
 * `construct()` when the module loads.
 */
export function applyConfig(config: Config): void {
  globalConfig = defu(config, globalConfig);

  if (config.auth) {
    globalAuthConfig = defu(config.auth, globalAuthConfig);
  }

  if (config.htmlRender) {
    globalHtmlRenderConfig = defu(config.htmlRender, globalHtmlRenderConfig);
  }

  if (config.uploads) {
    globalUploadsConfig = defu(config.uploads, globalUploadsConfig);
  }

  if (config.frontend) {
    globalFrontendConfig = defu(config.frontend, globalFrontendConfig);
  }
}
