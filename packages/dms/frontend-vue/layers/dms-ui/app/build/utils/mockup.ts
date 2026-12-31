import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTree, type PreviewNode } from "./blockPreview";
import {
  isBuiltRelation,
  isRelatedPage,
  type MockupBuiltRelation,
  type MockupRelatedPage,
} from "./mockupBuilt";
import { isPreviewHeader, type PreviewHeaderAction } from "./previewHeader";
import {
  isPreviewPageLayout,
  type PreviewPageLayout,
} from "./previewPageLayout";
import { isMockupEntities, type MockupEntityState } from "./mockupEntities";
import {
  isDock,
  isTopBar,
  type MockupDockState,
  type MockupTopBarState,
} from "./mockupChrome";
import { isSidebar, type MockupSidebar } from "./mockupSidebar";
import {
  isModuleComponent,
  type MockupModuleComponent,
  withListableModuleComponents,
} from "./mockupModuleComponents";
import {
  isMockupModules,
  isPagePlace,
  type MockupModule,
  type MockupPagePlace,
} from "./mockupModules";
import {
  isOptionalFooterPlacement,
  isOptionalList,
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
import type { SketchScheme } from "./sketch";

export { MOCKUP_FIELD_TYPES } from "./mockupEntities";

/** The most characters the mockup API takes for a title. */
export const MAX_TITLE_LENGTH = 120;
export type {
  MockupMenuNode,
  MockupRegisteredPage,
  MockupSettings,
} from "./mockupSettings";
export type {
  MockupCustomModule,
  MockupInstalledModule,
  MockupMissingModule,
  MockupModule,
} from "./mockupModules";
export { isMockupModules, providesTenancy } from "./mockupModules";
export type { MockupModuleComponent } from "./mockupModuleComponents";
export type { MockupSidebarWidget } from "./mockupSidebar";
export * from "./mockupApi";
export type { MockupEntityState } from "./mockupEntities";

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
  /** How the page stands against the page the app built that it copies or extends; absent when it relates to none. */
  built?: MockupBuiltRelation;
  /** Spec JSON pointer of each node, keyed by the layout path the preview gives it. */
  paths: Record<string, string>;
  /** The page's named states, in the spec's order, each drawn in place of the page while it is picked; absent when it has none. A sketch's states are its own. */
  states?: MockupPageStateEntry[];
}

/** The windows a page state opens over its page. */
export const PAGE_STATE_WINDOWS = [
  "modal",
  "drawer",
  "popover",
  "panel",
] as const;
export type PageStateWindow = (typeof PAGE_STATE_WINDOWS)[number];

/** A named state of a page: what changes from the page, drawn in its place while it is picked. */
export interface MockupPageStateEntry {
  /** Its key in the spec page's `states`. */
  name: string;
  title: string;
  description?: string;
  /** The window it opens over the page, whose blocks end its tree. */
  window?: { type: PageStateWindow; title: string };
  tree: PreviewNode[];
  /** Spec JSON pointer of each node the spec holds, keyed by layout path: in the page, or in the change that added it. */
  paths: Record<string, string>;
  headerActions?: PreviewHeaderAction[];
  /** The route of the state's fixture batch, as {@link MockupPageState.fixtures}. */
  fixtures?: string;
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
  /** The buttons the spec adds to the dashboard's header, on every page; absent when it adds none. */
  topBar?: MockupTopBarState;
  /** The chips the spec adds to the dashboard's dock, on every page; absent when it adds none. */
  dock?: MockupDockState;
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
  /** The custom components the installed modules register, which the Components canvas draws a card each of; absent when no installed module registers one. */
  moduleComponents?: MockupModuleComponent[];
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
}

/** One stored image of a card, as `GET /api/mockup` lists it. */
export interface MockupCardImage {
  /** When the image file was written, ISO 8601; the URL's cache-buster. */
  capturedAt: string;
  /** Whether the server judges the image current: its record holds the mockup's first page, drawing and design, the running DMS version and the card capture format. */
  isCurrent: boolean;
  /** The locale the image was drawn in; absent when no record vouches for the image. */
  locale?: string;
}

/** The stored images of a mockup's card, one per color scheme; a scheme with no image has no key. */
export type MockupCardImages = Partial<Record<SketchScheme, MockupCardImage>>;

interface MockupSummaryBase {
  name: string;
  title?: string;
  pages: number;
  /** The annotations still open. */
  openComments: number;
  source?: MockupSource;
  /** When `spec.json` last changed, ISO 8601. */
  updatedAt: string;
  /** The stored images of the first page, one per color scheme the dashboard draws them in. */
  captures: MockupCardImages;
  /** Why `spec.json` does not read, when it does not: the mockup can still be deleted or written over. */
  unreadable?: string;
  /** Each page that copies or extends a built page, in spec order: Sync from build is offered on each. */
  relatedPages: MockupRelatedPage[];
}

/** One row of `GET /api/mockup`: a draft, or a mockup built into real pages. */
export type MockupSummary = MockupSummaryBase &
  (
    | { status: "draft" }
    | { status: "built"; builtAt: string; builtPages: MockupBuiltPage[] }
  );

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

/** Whether a page's content reads right: its options, its tree, its fixtures, its built page and the pointers of its paths. */
function hasPageContent(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    isRecord(value.options) &&
    Array.isArray(value.tree) &&
    isPreviewTree(value.tree) &&
    isOptionalString(value.fixtures) &&
    (value.built === undefined || isBuiltRelation(value.built)) &&
    isRecord(value.paths) &&
    Object.values(value.paths).every((pointer) => isString(pointer))
  );
}

const WINDOW_NAMES: ReadonlySet<string> = new Set(PAGE_STATE_WINDOWS);

function isStateWindow(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    isString(value.type) &&
    WINDOW_NAMES.has(value.type) &&
    isString(value.title)
  );
}

function isPageStateEntry(
  value: Parameters<typeof isObject>[0],
): value is MockupPageStateEntry {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.title) &&
    isOptionalString(value.description) &&
    (value.window === undefined || isStateWindow(value.window)) &&
    Array.isArray(value.tree) &&
    isPreviewTree(value.tree) &&
    isRecord(value.paths) &&
    Object.values(value.paths).every((pointer) => isString(pointer)) &&
    isPreviewHeader({ title: value.title, actions: value.headerActions }) &&
    isOptionalString(value.fixtures)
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
    hasPageContent(value) &&
    isOptionalList(value.states, isPageStateEntry)
  );
}

/** Whether the parts of a state a spec may leave out are each absent or well-formed. */
function hasValidParts(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    (value.sidebar === undefined || isSidebar(value.sidebar)) &&
    (value.topBar === undefined || isTopBar(value.topBar)) &&
    (value.dock === undefined || isDock(value.dock)) &&
    (value.modules === undefined || isMockupModules(value.modules)) &&
    (value.entities === undefined || isMockupEntities(value.entities)) &&
    (value.tenants === undefined || isMockupTenants(value.tenants)) &&
    (value.settings === undefined || isMockupSettings(value.settings)) &&
    isOptionalList(value.modulePages, isRegisteredPage) &&
    isOptionalList(value.moduleComponents, isModuleComponent) &&
    isOptionalList(value.absentModules, isString)
  );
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
  const state = withListableModuleComponents(value);
  return isMockupState(state) ? state : undefined;
}

function isCardImage(
  value: Parameters<typeof isObject>[0],
): value is MockupCardImage {
  return (
    isRecord(value) &&
    isString(value.capturedAt) &&
    typeof value.isCurrent === "boolean" &&
    isOptionalString(value.locale)
  );
}

function isCardImages(
  value: Parameters<typeof isObject>[0],
): value is MockupCardImages {
  return (
    isRecord(value) &&
    (value.light === undefined || isCardImage(value.light)) &&
    (value.dark === undefined || isCardImage(value.dark))
  );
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
    isRecord(value) && isDashboardPath(value.path) && isString(value.title)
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
    isCardImages(value.captures) &&
    isOptionalString(value.unreadable) &&
    Array.isArray(value.relatedPages) &&
    value.relatedPages.every(isRelatedPage)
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
