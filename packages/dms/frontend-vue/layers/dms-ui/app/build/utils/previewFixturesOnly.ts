import type { InjectionKey } from "vue";

/**
 * Set on the blocks a mockup's spec writes, in a preview drawn on fixtures:
 * a stored file their values name is fixture data, so it resolves to no file
 * and is never read from the site's file routes.
 */
export const FIXTURE_DATA_KEY: InjectionKey<boolean> = Symbol(
  "dms-preview-fixture-data",
);

export const IN_BLOCK_PREVIEW_KEY: InjectionKey<boolean> = Symbol(
  "dms-in-block-preview",
);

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

/** The value of {@link MOCKUP_PAGE_FRAME_QUERY} on a frame of the viewer's Overview: a frame of the viewer that has no zoom wheel of its own. */
export const MOCKUP_OVERVIEW_FRAME_VALUE = "overview";

/** Where the backend serves a page's block routes: every API path of a live block starts with it. */
export const LIVE_API_PREFIX = "/dms/pages/";

/** The routes answering a mockup's fixtures and its own state. */
export const MOCKUP_ROUTES = "/api/mockup/";

/**
 * The site's own API, which a connection of the frame may reach: the routes
 * of the modules (`/api/`) and of the DMS (`/dms/`), where the real blocks of
 * a registered page read their data and the dashboard reads its shell (the
 * realtime session, the account's permissions, the system state). A real
 * block's routes are the ones its page and its module serve, so no list of
 * pages covers them.
 */
export const SITE_API_ROUTES = ["/api/", "/dms/"];

/** The preview page itself, which a development reload fetches again; the app serves it under its `base`. */
const PREVIEW_ROUTE = "dms-preview";

/**
 * Where the dashboard's own scripts, styles, fonts and images are served,
 * under the app's `base`: `assets/` and `images/` built, the others in
 * development, the fonts and logos of the design systems
 * (`@dms-design/`) among them.
 */
const ASSET_PATHS = [
  "assets/",
  "images/",
  "_nuxt/",
  "frontend-modules/",
  "node_modules/",
  "@fs/",
  "@id/",
  "@vite/",
  "@dms-design/",
];

/** Content a URL can carry itself, with no request. */
const INLINE = "data: blob:";

/** The parts of the frame's location the policy is built from. */
export type PolicyLocation = Pick<Location, "origin" | "host" | "protocol">;

/**
 * The Content Security Policy of a preview drawn on fixtures. Every kind of
 * load (images, media, styles and the URLs they import, fonts, prefetches,
 * workers) reaches the mockup's routes, the dashboard's own and its assets
 * under the app's `base` only, so no value a block holds can make the frame
 * load a live resource,
 * whatever block or data type draws it. Connections also reach the site's own
 * API ({@link SITE_API_ROUTES}), always, so the document does not depend on
 * which pages a mockup draws: the real blocks of a registered page read their
 * page's routes and their module's. What keeps a block the spec writes off
 * those routes is the check of each node, not this policy: a node that is not
 * a real block is refused a URL under them (`resolvePreviewTree`), a block
 * that needs a controller is refused, and a stored file its values name is
 * never read ({@link FIXTURE_DATA_KEY}). Scripts stay the dashboard's own: the
 * frame loads block code after the policy is set, and no value a block draws
 * becomes a script.
 */
export function fixturesOnlyPolicy(
  location: PolicyLocation,
  base: string,
): string {
  const at = (paths: readonly string[]) =>
    paths.map((path) => `${location.origin}${path}`).join(" ");
  const assets = ASSET_PATHS.map((path) => `${base}${path}`);
  const socket = location.protocol === "https:" ? "wss:" : "ws:";
  const loads = `${INLINE} ${at([MOCKUP_ROUTES, ...assets])}`;
  return [
    `default-src ${loads}`,
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:`,
    `worker-src ${loads}`,
    `style-src 'unsafe-inline' ${loads}`,
    `connect-src ${at([...SITE_API_ROUTES, `${base}${PREVIEW_ROUTE}`, ...assets])} ${socket}//${location.host}`,
    "frame-src 'none'",
    "object-src 'none'",
  ].join("; ");
}

/**
 * Puts {@link fixturesOnlyPolicy} on the document, for the app's `base`. The
 * browser enforces it on every request made after, and it lasts as long as
 * the document: the page that embeds the preview loads another document to
 * read live routes.
 */
export function applyFixturesOnlyPolicy(
  document: Document,
  location: PolicyLocation,
): void {
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = fixturesOnlyPolicy(location, import.meta.env.BASE_URL);
  document.head.prepend(meta);
}
