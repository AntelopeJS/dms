/** The query `/dms-preview` reads to draw a mockup on its fixtures alone, and its value. */
export const FIXTURES_ONLY_QUERY = "fixtures";
export const FIXTURES_ONLY_VALUE = "only";

/**
 * The query that marks `/dms-preview` as the mockup viewer's page frame, on
 * sample or real data alike, and its value: that frame hands the viewer its
 * zoom wheel and reports where its blocks sit while not inspecting.
 */
export const MOCKUP_PAGE_FRAME_QUERY = "frame";
export const MOCKUP_PAGE_FRAME_VALUE = "page";

/** The query of `/dms-preview` that names a page the mockup draws live, repeated: the API path under which that page serves its block routes. */
export const LIVE_QUERY = "live";

/** Where the backend serves a page's block routes: every API path of a live block starts with it. */
export const LIVE_API_PREFIX = "/dms/pages/";

/**
 * The API path of a page a mockup may draw live: `/dms/pages/` and a slug of
 * letters, digits, `_` and `-`. A page whose slug has a route parameter has no
 * such path, and its blocks reach no route of a fixtures-only frame.
 */
const LIVE_API_PATTERN = /^\/dms\/pages(?:\/[\w-]+)+$/;

/** Whether `value` is the API path of a page a fixtures-only frame may let its live blocks call. */
export function isLiveApi(value: string): boolean {
  return LIVE_API_PATTERN.test(value);
}

/** The routes answering a mockup's fixtures and its own state. */
const MOCKUP_ROUTES = "/api/mockup/";

/**
 * What the dashboard reads on any page, none of it a block's data: its
 * realtime session and page topics, its icons, the account's permissions,
 * the system and onboarding state its shell checks, and the preview page
 * itself, which a development reload fetches again.
 */
const SHELL_ROUTES = [
  "/api/realtime/",
  "/api/_dms/",
  "/api/system-state",
  "/api/onboarding/informations",
  "/dms/permissions",
  "/dms-preview",
];

/**
 * Where the dashboard's own scripts, styles, fonts and images are served:
 * `/assets/` and `/images/` built, the others in development.
 */
const ASSET_PATHS = [
  "/assets/",
  "/images/",
  "/_nuxt/",
  "/frontend-modules/",
  "/node_modules/",
  "/@fs/",
  "/@id/",
  "/@vite/",
];

/** Content a URL can carry itself, with no request. */
const INLINE = "data: blob:";

/** The parts of the frame's location the policy is built from. */
export type PolicyLocation = Pick<Location, "origin" | "host" | "protocol">;

/**
 * The Content Security Policy of a preview drawn on fixtures. Every kind of
 * load (images, media, styles and the URLs they import, fonts, prefetches,
 * workers) and every connection reaches the mockup's routes, the
 * dashboard's own and its assets only, so no value a block holds can make
 * the frame read a live route, whatever block or data type draws it.
 * Scripts stay the dashboard's own: the frame loads block code after the
 * policy is set, and no value a block draws becomes a script.
 *
 * `liveApis` are the API paths of the pages whose real blocks the mockup
 * draws: connections reach each one's routes, and no other page's. A path
 * that is not {@link isLiveApi} is left out, so a crafted one admits nothing.
 */
export function fixturesOnlyPolicy(
  location: PolicyLocation,
  liveApis: readonly string[] = [],
): string {
  const at = (paths: readonly string[]) =>
    paths.map((path) => `${location.origin}${path}`).join(" ");
  const socket = location.protocol === "https:" ? "wss:" : "ws:";
  const loads = `${INLINE} ${at([MOCKUP_ROUTES, ...ASSET_PATHS])}`;
  const pages = liveApis.filter(isLiveApi).flatMap((api) => [api, `${api}/`]);
  return [
    `default-src ${loads}`,
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:`,
    `worker-src ${loads}`,
    `style-src 'unsafe-inline' ${loads}`,
    `connect-src ${at([MOCKUP_ROUTES, ...SHELL_ROUTES, ...pages, ...ASSET_PATHS])} ${socket}//${location.host}`,
    "frame-src 'none'",
    "object-src 'none'",
  ].join("; ");
}

/**
 * Puts {@link fixturesOnlyPolicy} on the document. The browser enforces it
 * on every request made after, and it lasts as long as the document: the
 * page that embeds the preview loads another document to read live routes.
 */
export function applyFixturesOnlyPolicy(
  document: Document,
  location: PolicyLocation,
  liveApis: readonly string[] = [],
): void {
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = fixturesOnlyPolicy(location, liveApis);
  document.head.prepend(meta);
}
