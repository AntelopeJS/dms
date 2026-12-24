/**
 * The renderer a frontend module is written for. The DMS keys its frontend
 * registry on it, and serves a renderer only the modules registered for its
 * name and the major of its version.
 *
 * It names a framework, not a loader release: `{ name: "vue", version: "3" }`
 * is Vue 3, whichever `@antelopejs/dms-frontend` release loads it. The loader
 * releases a module runs on are declared by the module itself, in the
 * package.json of its `sourcePath`, under `engines` keyed by the loader package
 * (`"@antelopejs/dms-frontend": ">=0.4.0 <0.5.0"`). The loader reads that file,
 * with or without a backend, and refuses a module whose range excludes it; the
 * DMS passes the directory through without reading it.
 */
export interface FrontendRendererMetadata {
  /** Framework the module targets, such as `vue`. */
  name: string;
  /** Version of that framework, compared by major only, such as `3`. */
  version: string;
}

export type FrontendModuleValue =
  | string
  | number
  | boolean
  | null
  | FrontendModuleValue[]
  | FrontendModuleOptions;

export interface FrontendModuleOptions {
  [key: string]: FrontendModuleValue;
}

export interface AddFrontendModuleOptions {
  name: string;
  sourcePath: string;
  renderer: FrontendRendererMetadata;
  options?: FrontendModuleOptions;
  privateOptions?: FrontendModuleOptions;
  priority?: number;
  configKey?: string;
  /**
   * Absolute backend API paths (`/api/...`) the frontend server may open a
   * session from on behalf of this module.
   *
   * A module whose own flow ends on an authenticated user — a self-service
   * registration completing, an invitation being redeemed — names here the
   * backend route that mints the token pair. The frontend server then accepts
   * that path on its `/auth/establish` route and seals its session cookie from
   * the tokens it fetched itself, so the browser never carries one.
   *
   * Declaring a path is what makes it a session-opening route: any backend
   * endpoint left out stays refused, and the operator can still widen the list
   * per deployment through the frontend server's
   * `DMS_AUTH_ESTABLISH_ENDPOINTS`. The DMS's own login, signup and 2FA routes
   * are wired into the frontend server directly and need no declaration.
   *
   * Each entry must be an absolute path under `/api/`, with no query string
   * and no segment that climbs out of it; anything else is rejected at
   * registration.
   */
  authEstablishEndpoints?: string[];
  /**
   * Backend API routes this module serves to callers outside the dashboard: a
   * mail or payment provider's webhook, a script.
   *
   * The frontend server's proxy asks every state-changing request for a
   * same-site `Origin` and sends it with the signed-in user's session. A
   * declared route needs no `Origin`, is never sent the session (so a
   * cross-site form posting to it acts as nobody, and the route authenticates
   * its caller itself), and receives the module's declared headers.
   *
   * Malformed entries are rejected at registration (see
   * {@link FrontendPublicEndpoint}).
   */
  publicEndpoints?: FrontendPublicEndpoint[];
  /**
   * Backend prefixes, outside `/api/**` and `/dms/**`, the browser reaches
   * through the frontend server: a media prefix, a webhook prefix.
   *
   * The frontend server proxies only the prefixes declared to it and answers
   * every other path with a page, so a backend route this module's frontend,
   * a provider or a link calls outside the DMS's prefixes is declared here.
   * Malformed entries are rejected at registration (see
   * {@link FrontendBackendProxy}).
   */
  backendProxies?: FrontendBackendProxy[];
}

/** A backend prefix the frontend server proxies. */
export interface FrontendBackendProxy {
  /**
   * `/x` (that path), `/x/*` (one segment below) or `/x/**` (the path and
   * everything below); the first segment literal, and outside the
   * renderer's own paths (`/api/_dms`, `/@`, `/assets`, `/node_modules`).
   */
  path: string;
  /**
   * `session` (the default): the frontend server adds the session's access
   * token, and a state-changing request needs the frontend's own `Origin`.
   * `none`: never sends the session, for media or a webhook that
   * authenticates its caller itself. `bearer`: never sends the session
   * either, and relays the client's own `Authorization` header (with the
   * MCP transport headers), for a backend route an agent calls with its own
   * token, such as `/dms/mcp`.
   */
  auth?: "session" | "none" | "bearer";
}

/** A backend route a frontend module serves to anyone. */
export interface FrontendPublicEndpoint {
  /**
   * Absolute path under `/api/`; a `*` segment matches exactly one segment
   * (`/api/mailing/events/:provider` is written `/api/mailing/events/*`). The
   * first segment after `/api/` is literal (the module's own prefix), never
   * `*`. No query string, no prefix match, no `.` / `..` segment.
   */
  path: string;
  /** Methods it answers: GET, HEAD, POST, PUT, PATCH or DELETE. Default `["POST"]`. */
  methods?: string[];
  /**
   * The module's own `x-` request headers the proxy relays to it (a webhook
   * secret). Headers a proxy or the DMS gives a meaning to (`x-forwarded-*`,
   * `x-real-ip`, `x-dms-*`, `x-inertia*`, method overrides) are refused.
   */
  headers?: string[];
}

/**
 * A module's frontend registration as both the backend and the frontend build
 * compute it from the module's configuration. Its `privateOptions`, if any,
 * hold their shape only, every value an empty string: the backend fills in its
 * secrets before `AddFrontendModule`, and the frontend server fills them from
 * its own environment when it starts (`DMS_HTML_RENDER_SECRET`,
 * `DMS_PRIVATE_OPTIONS`…).
 */
export type FrontendModuleRegistration = AddFrontendModuleOptions;

/** What a {@link FrontendModuleFunction} knows besides the module's config. */
export interface FrontendModuleContext {
  /** Whether the project runs in development, as the core reports it. */
  dev: boolean;
}

/**
 * The pure `config → registration` function a module ships with its
 * frontend, named in its package.json:
 *
 * ```json
 * { "dmsFrontend": "dist/frontend-module.js" }
 * ```
 *
 * The file exports it as `frontendModule`. The backend passes its result to
 * `AddFrontendModule` (adding the private options); `@antelopejs/dms-frontend`
 * calls it with the configuration it evaluates from `antelope.config.ts`, so
 * a frontend builds and starts without asking a backend. It reads nothing
 * but its arguments: no runtime interface, no database, no network. A module
 * that registers no frontend in this configuration returns `undefined`.
 */
export type FrontendModuleFunction<TConfig = unknown> = (
  config: TConfig,
  context: FrontendModuleContext,
) => FrontendModuleRegistration | undefined;

export interface FrontendModuleMetadata {
  name: string;
  sourcePath: string;
  renderer: FrontendRendererMetadata;
  priority: number;
  options: FrontendModuleOptions;
  /**
   * Absolute backend API paths (`/api/...`) the frontend server may open a
   * session from on behalf of this module, as declared by
   * {@link AddFrontendModuleOptions.authEstablishEndpoints}. Empty when the
   * module declared none.
   */
  authEstablishEndpoints: string[];
  /**
   * The routes this module serves to anyone, as declared by
   * {@link AddFrontendModuleOptions.publicEndpoints}. Empty when the module
   * declared none.
   */
  publicEndpoints: FrontendPublicEndpoint[];
  /**
   * The backend prefixes this module declares, as
   * {@link AddFrontendModuleOptions.backendProxies}, each with its `auth`.
   * Empty when the module declared none.
   */
  backendProxies: Required<FrontendBackendProxy>[];
}
