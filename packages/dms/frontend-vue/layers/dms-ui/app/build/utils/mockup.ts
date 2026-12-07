import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTree, type PreviewNode } from "./blockPreview";
import { isPreviewHeader, type PreviewHeaderAction } from "./previewHeader";
import {
  isPreviewPageLayout,
  type PreviewPageLayout,
} from "./previewPageLayout";
import { isMockupEntities, type MockupEntityState } from "./mockupEntities";
import {
  isMockupModules,
  isPagePlace,
  type MockupModule,
  type MockupPagePlace,
} from "./mockupModules";
import {
  isOptionalFooterPlacement,
  isOptionalString,
  isRecord,
} from "./recordGuards";
import {
  isMockupSettings,
  isRegisteredPage,
  type MockupRegisteredPage,
  type MockupSettings,
} from "./mockupSettings";
import { isMockupTenants, type MockupTenant } from "./mockupTenants";

export { MOCKUP_FIELD_TYPES } from "./mockupEntities";
export type {
  MockupMenuNode,
  MockupRegisteredBlock,
  MockupRegisteredPage,
  MockupSettings,
} from "./mockupSettings";
export type {
  MockupCustomModule,
  MockupExtensionMenu,
  MockupInstalledModule,
  MockupMissingModule,
  MockupModule,
  MockupModuleExtension,
  MockupModulePage,
  MockupModuleRoot,
  MockupModuleSetting,
  MockupPagePlace,
} from "./mockupModules";
export { isMockupModules, providesTenancy } from "./mockupModules";
export type {
  MockupEntityField,
  MockupEntityState,
  MockupFieldType,
} from "./mockupEntities";

/** A problem in `spec.json`, at a JSON pointer into it (`""` is the whole file). */
export interface MockupIssue {
  path: string;
  message: string;
  /** What is wrong, in a few words: the head of its row in the Problems menu. */
  title: string;
  /** The change that clears it, in a few words: the fix line of its row. */
  hint: string;
}

/** The pointer and the sentence of a spec the backend refused to write. */
export type MockupRefusal = Pick<MockupIssue, "path" | "message">;

/** What the spec likely does not show as meant, with the change that clears it. */
export interface MockupWarning extends MockupIssue {
  /** The change to the spec that clears it, as the agent reads it; absent from a backend that sends none. */
  fix?: string;
  /** The pointer of the block it concerns, when `path` is elsewhere, such as the fixture the block reads. */
  block?: string;
}

/** What a problem row leads to: the pointer it is at and the block it is about; an issue has no block. */
export type MockupProblemTarget = Pick<MockupWarning, "path" | "block">;

export interface MockupPageOptions {
  theme?: string;
  locale?: string;
  padding?: boolean;
}

export interface MockupLivePage {
  /** Its builder ref, the page "Build it" updates. */
  ref: string;
  /** The version of the live page the spec page records: the live page is out of sync once its own version moves on. */
  version: string;
}

/** A section of the sidebar: a category of the dashboard's menu, its pages under its header. */
export interface MockupCategory {
  id: string;
  title: string;
  icon?: string;
  /** `"footer"` pins the section at the bottom of the sidebar, as a root category with that placement; absent for the scrolling menu. */
  placement?: "footer";
}

/** The route of a sub-page: its parameter, and the row it shows while no link names one. */
export interface MockupPageRoute {
  param: string;
  sample?: string;
}

export interface MockupPageState {
  id: string;
  title: string;
  /** Where the page lives: the app's menu, a module's root, the Settings, or an existing page the spec extends. */
  place: MockupPagePlace;
  /** The id of the section the page is listed under; none for the default one, and for a page of a module. */
  category?: string;
  /** The sidebar leaves the page out: a detail or form page another page opens. */
  menu?: false;
  /** The page is one sketch, its whole `tree`, drawn inside the real page header and sidebar. */
  custom?: true;
  /** The mockup drew the page, not the spec: a table's generated form page, a settings page or a module page, which no spec page holds, so nothing on it is edited; it is commented as a whole. */
  generated?: true;
  /** The page it is a sub-page of. */
  parent?: string;
  /** Its route parameter, when it shows one row of its parent's rows. */
  route?: MockupPageRoute;
  /** The pages it links to, in the spec's order. */
  links?: string[];
  /** The page header's icon, description and buttons, as the spec page writes them. */
  icon?: string;
  description?: string;
  headerActions?: PreviewHeaderAction[];
  /** The layout the page is drawn in; the dashboard frame when absent. A custom layout is resolved: its regions come with the page. */
  layout?: PreviewPageLayout;
  options: MockupPageOptions;
  /** What `DmsBlockPreview` draws: fixtures resolved, sketch nodes passed through. */
  tree: PreviewNode[];
  /**
   * The route of the page's fixture batch, `?v=` the digest of its content
   * and of which fixtures a tenant sees only its own rows of: it changes with
   * the fixtures the page reads, for every tenant, so a page whose fixtures
   * changed is another page object. Absent when the page reads no fixture.
   */
  fixtures?: string;
  livePage?: MockupLivePage;
  /** The version of the page it extends that the extension was last in sync with; set on an extension. */
  sourceVersion?: string;
  /** Spec JSON pointer of each node, keyed by the layout path the preview gives it. */
  paths: Record<string, string>;
}

/** A sketch the sidebar draws among its widgets in every page of the mockup. */
export interface MockupSidebarWidget {
  id: string;
  title?: string;
  /** Checked markup: empty when the spec's was refused. */
  html: string;
  css?: string;
  /** Frame height in CSS pixels. */
  height: number;
}

/** What the mockup adds to the sidebar beside its pages. */
export interface MockupSidebar {
  widgets: MockupSidebarWidget[];
}

export interface MockupState {
  name: string;
  title?: string;
  /** Moves on every successful read of the spec file. */
  revision: number;
  /** Names what draws the first page as the spec holds it: the image of that page is uploaded with it, and refused once the spec changed. Absent when the spec has no first page. */
  firstPageDrawing?: string;
  /** True while the backend reports `spec.json` gone, as for a mockup deleted or renamed outside the dashboard; absent otherwise. */
  specMissing?: true;
  /** Why `spec.json` does not read, while it does not; absent otherwise. */
  specUnreadable?: string;
  /** The sidebar's sections, in the menu's order; absent when the spec has none. */
  categories?: MockupCategory[];
  /** Absent when the spec adds nothing to the sidebar. */
  sidebar?: MockupSidebar;
  /** The mockup's modules: the catalog modules the project runs, then the spec's own; absent when there is none. */
  modules?: MockupModule[];
  /** The spec's entities, in spec order; absent when the spec has none. */
  entities?: MockupEntityState[];
  /** `fixtures.tenants` of the spec: the workspaces SaaS mode lists; absent when the spec has none. */
  tenants?: MockupTenant[];
  /** `data.connection` of the spec: the external connection the explorer introspects; absent when the spec has no `data`. */
  connection?: string;
  /** The dashboard's real settings: its menu and its pages, which the viewer draws as they are. Absent while no settings root is registered. */
  settings?: MockupSettings;
  /** The pages the installed modules own outside the settings, as the real dashboard serves them: the viewer draws them read-only. Absent when no installed module owns one. */
  modulePages?: MockupRegisteredPage[];
  /** The ids of the catalog modules the mockup lacks, neither run by the project nor listed by the spec: the sidebar draws no widget of theirs. Absent when there is none. */
  absentModules?: string[];
  pages: MockupPageState[];
  issues: MockupIssue[];
  /** What the spec likely does not show as meant; absent from a backend that reports none. */
  warnings?: MockupWarning[];
}

/** Who wrote a mockup: the dashboard chat, Claude Code or Codex. */
export type MockupSource = "chat" | "claude-code" | "codex";

export const MOCKUP_SOURCES: readonly MockupSource[] = [
  "chat",
  "claude-code",
  "codex",
];

/** A page a built mockup made: a path of the dashboard, and its link's text. */
export interface MockupBuiltPage {
  path: string;
  title: string;
  /** The mockup page linked to the live page, which an update from the page converts over. */
  pageId?: string;
  /** Whether the live page changed since its linked mockup page was converted or built. */
  changed: boolean;
}

interface MockupSummaryBase {
  name: string;
  title?: string;
  pages: number;
  /** The annotations still open. */
  openComments: number;
  source?: MockupSource;
  /** When `spec.json` last changed, ISO 8601. */
  updatedAt: string;
  /** When the stored image of the first page was last written, ISO 8601; absent when the mockup has none. */
  capturedAt?: string;
  /** Why `spec.json` does not read, when it does not: the mockup can still be deleted or written over. */
  unreadable?: string;
}

/** One row of `GET /api/mockup`: a draft, or a mockup built into real pages. */
export type MockupSummary = MockupSummaryBase &
  (
    | { status: "draft" }
    | { status: "built"; builtAt: string; builtPages: MockupBuiltPage[] }
  );

export type MockupWidth = "desktop" | "mobile";

export const MOCKUP_WIDTH_OPTIONS: readonly MockupWidth[] = [
  "desktop",
  "mobile",
];

/** The frame width, in CSS pixels, of each {@link MockupWidth}. */
export const MOCKUP_WIDTHS: Record<MockupWidth, number> = {
  desktop: 1280,
  mobile: 390,
};

export const MOCKUP_LIST_ENDPOINT = "/api/mockup";

/** The path under a mockup's endpoint of the stored image of its first page. */
export const MOCKUP_CAPTURE_SUFFIX = "/capture";

/** The path under a mockup's endpoint of the images the Overview captured of its pages: all of them on a `GET`, `/<page>` on a `PUT`. */
export const MOCKUP_PAGE_CAPTURES_SUFFIX = "/captures";

/** Event of the state stream carrying a {@link MockupState}. */
export const MOCKUP_STATE_EVENT = "state";

/** Event of the state stream carrying the patch from the state the stream sent last to the state now. */
export const MOCKUP_PATCH_EVENT = "patch";

/** Event of the state stream carrying `{ annotations }`. */
export const MOCKUP_ANNOTATIONS_EVENT = "annotations";

/** The path of a mockup's API, `suffix` included (`/events`, `/annotations/<id>`). */
export function mockupEndpoint(name: string, suffix = ""): string {
  return `${MOCKUP_LIST_ENDPOINT}/${encodeURIComponent(name)}${suffix}`;
}

/**
 * The URL of the stored image of a mockup's first page. `capturedAt` makes
 * it a new URL each time the image is written, so a browser that kept the
 * old one asks again. `baseURL` is the API's own, which the session cookie
 * authenticates an image request on.
 */
export function mockupCaptureUrl(
  baseURL: string | undefined,
  name: string,
  capturedAt: string,
): string {
  const origin = baseURL?.replace(/\/+$/, "") ?? "";
  return `${origin}${mockupEndpoint(name, MOCKUP_CAPTURE_SUFFIX)}?v=${encodeURIComponent(capturedAt)}`;
}

export function isMockupWidth(value: string | undefined): value is MockupWidth {
  return value !== undefined && Object.hasOwn(MOCKUP_WIDTHS, value);
}

/** The first value of a query parameter, `undefined` when it is absent or empty. */
export function readQueryValue(
  value: string | null | undefined | readonly (string | null)[],
): string | undefined {
  const first = isString(value) ? value : value?.[0];
  return isString(first) && first !== "" ? first : undefined;
}

function isIssue(value: Parameters<typeof isObject>[0]): value is MockupIssue {
  return (
    isRecord(value) &&
    isString(value.path) &&
    isString(value.message) &&
    isString(value.title) &&
    isString(value.hint)
  );
}

function isWarning(
  value: Parameters<typeof isObject>[0],
): value is MockupWarning {
  return (
    isRecord(value) &&
    isIssue(value) &&
    (value.fix === undefined || isString(value.fix)) &&
    (value.block === undefined || isString(value.block))
  );
}

/** Whether `value` is a section of the sidebar. */
export function isMockupCategory(
  value: Parameters<typeof isObject>[0],
): value is MockupCategory {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalFooterPlacement(value.placement)
  );
}

function isPageRoute(
  value: Parameters<typeof isObject>[0],
): value is MockupPageRoute {
  return (
    isRecord(value) && isString(value.param) && isOptionalString(value.sample)
  );
}

/** Whether a page's place among the others reads right: out of the menu, under a parent, on a route, linking to pages. */
function hasPagePlace(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    (value.menu === undefined || value.menu === false) &&
    (value.custom === undefined || value.custom === true) &&
    (value.generated === undefined || value.generated === true) &&
    isOptionalString(value.parent) &&
    (value.route === undefined || isPageRoute(value.route)) &&
    (value.links === undefined ||
      (Array.isArray(value.links) && value.links.every(isString)))
  );
}

/** Whether a page's content reads right: its options, its tree, its fixtures, the live page it converts and the pointers of its paths. */
function hasPageContent(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    isRecord(value.options) &&
    Array.isArray(value.tree) &&
    isPreviewTree(value.tree) &&
    isOptionalString(value.fixtures) &&
    (value.livePage === undefined ||
      (isRecord(value.livePage) &&
        isString(value.livePage.ref) &&
        isString(value.livePage.version))) &&
    isOptionalString(value.sourceVersion) &&
    isRecord(value.paths) &&
    Object.values(value.paths).every((pointer) => isString(pointer))
  );
}

/** Whether `value` is a page of a state, every field of it checked. */
export function isPageState(
  value: Parameters<typeof isObject>[0],
): value is MockupPageState {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isPagePlace(value.place) &&
    isOptionalString(value.category) &&
    hasPagePlace(value) &&
    isPreviewHeader({
      title: value.title,
      icon: value.icon,
      description: value.description,
      actions: value.headerActions,
    }) &&
    (value.layout === undefined || isPreviewPageLayout(value.layout)) &&
    hasPageContent(value)
  );
}

function isSidebarWidget(
  value: Parameters<typeof isObject>[0],
): value is MockupSidebarWidget {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isOptionalString(value.title) &&
    isString(value.html) &&
    isOptionalString(value.css) &&
    isNumber(value.height)
  );
}

function isSidebar(
  value: Parameters<typeof isObject>[0],
): value is MockupSidebar {
  return (
    isRecord(value) &&
    Array.isArray(value.widgets) &&
    value.widgets.every(isSidebarWidget)
  );
}

/** Whether the parts of a state a spec may leave out are each absent or well-formed. */
function hasValidParts(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    (value.sidebar === undefined || isSidebar(value.sidebar)) &&
    (value.modules === undefined || isMockupModules(value.modules)) &&
    (value.entities === undefined || isMockupEntities(value.entities)) &&
    (value.tenants === undefined || isMockupTenants(value.tenants)) &&
    (value.settings === undefined || isMockupSettings(value.settings)) &&
    isOptionalList(value.modulePages, isRegisteredPage) &&
    isOptionalList(value.absentModules, isString)
  );
}

function isOptionalList(
  value: Parameters<typeof isObject>[0],
  isItem: (item: Parameters<typeof isObject>[0]) => boolean,
): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isItem));
}

function isMockupState(
  value: Parameters<typeof isObject>[0],
): value is MockupState {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isOptionalString(value.title) &&
    isNumber(value.revision) &&
    (value.specMissing === undefined || value.specMissing === true) &&
    isOptionalString(value.specUnreadable) &&
    isOptionalList(value.categories, isMockupCategory) &&
    hasValidParts(value) &&
    isOptionalString(value.connection) &&
    Array.isArray(value.pages) &&
    value.pages.every(isPageState) &&
    Array.isArray(value.issues) &&
    value.issues.every(isIssue) &&
    isOptionalList(value.warnings, isWarning)
  );
}

/** The state a stream event carries, or undefined when the data is not one. */
export function parseMockupState(
  value: Parameters<typeof isObject>[0],
): MockupState | undefined {
  return isMockupState(value) ? value : undefined;
}

function isSource(
  value: Parameters<typeof isString>[0],
): value is MockupSource {
  const sources: readonly unknown[] = MOCKUP_SOURCES;
  return sources.includes(value);
}

/**
 * A path of the dashboard, by the backend's `RELATIVE_ROUTE_PATTERN`: one
 * leading `/`, no host (`//host`, `/\host`), no whitespace, and no control
 * character, which a URL parser drops: `/<tab>/host` reads `//host`.
 */
export function isDashboardPath(
  value: Parameters<typeof isString>[0],
): boolean {
  return isString(value) && /^\/(?![/\\])[^\s\p{Cc}]*$/u.test(value);
}

function isBuiltPage(
  value: Parameters<typeof isObject>[0],
): value is MockupBuiltPage {
  return (
    isRecord(value) &&
    isDashboardPath(value.path) &&
    isString(value.title) &&
    typeof value.changed === "boolean" &&
    (value.pageId === undefined || isString(value.pageId))
  );
}

function isSummaryBase(
  value: Parameters<typeof isObject>[0],
): value is MockupSummaryBase {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isOptionalString(value.title) &&
    isNumber(value.pages) &&
    isNumber(value.openComments) &&
    (value.source === undefined || isSource(value.source)) &&
    isString(value.updatedAt) &&
    isOptionalString(value.capturedAt) &&
    isOptionalString(value.unreadable)
  );
}

function isSummary(
  value: Parameters<typeof isObject>[0],
): value is MockupSummary {
  if (!isRecord(value) || !isSummaryBase(value)) return false;
  if (value.status === "draft") return true;
  return (
    value.status === "built" &&
    isString(value.builtAt) &&
    Array.isArray(value.builtPages) &&
    value.builtPages.every(isBuiltPage)
  );
}

/** The summary a row of `GET /api/mockup` is, or undefined when the row is not one. */
export function parseMockupSummary(
  value: Parameters<typeof isObject>[0],
): MockupSummary | undefined {
  return isSummary(value) ? value : undefined;
}

/** The mockups of a `GET /api/mockup` answer, or undefined when it is not one. */
export function parseMockupList(
  value: Parameters<typeof isObject>[0],
): MockupSummary[] | undefined {
  if (!isRecord(value)) return undefined;
  const { results } = value;
  return Array.isArray(results) && results.every(isSummary)
    ? results
    : undefined;
}

/**
 * The spec JSON pointer of the node the preview calls `layoutPath`, or
 * undefined when the page's tree has no such node (a stale selection, or a
 * node a sketch or a notice replaced).
 */
export function specPointerFor(
  page: Pick<MockupPageState, "paths">,
  layoutPath: string,
): string | undefined {
  return Object.hasOwn(page.paths, layoutPath)
    ? page.paths[layoutPath]
    : undefined;
}

/** The layout path the preview gives the node at spec `pointer`, or undefined when it draws none. */
export function layoutPathFor(
  page: Pick<MockupPageState, "paths">,
  pointer: string,
): string | undefined {
  return Object.entries(page.paths).find(([, at]) => at === pointer)?.[0];
}
