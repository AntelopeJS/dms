import type { RegisteredPage, RegisteredSettings } from "../types";
import { stampedIdIssues } from "./anchor";
import { pageDescriptionWarnings } from "./page-descriptions";
import { readCatalog } from "./block-catalog";
import { compileLayouts } from "./compile-layouts";
import type { MockupModuleComponent } from "./module-component";
import { compileEntry } from "./compile-page-states";
import type { SpecPage, SpecScope } from "./compile-pages";
import {
  compileNode,
  type PageScope,
  ROOT_LAYOUT_PREFIX,
} from "./compile-nodes";
import { readOnlyConnectionIssues } from "./data-access";
import { compileEntities, entityIssues } from "./entities";
import { compileFlows } from "./compile-flows";
import { entityWarnings } from "./entity-warnings";
import { fixtureAnswers, sampleAnswer } from "./fixture-answers";
import { formPageModeIssues } from "./form-page-modes";
import { materializeFixtures } from "./generate";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  type MockupCategory,
  type MockupEntityState,
  type MockupIssue,
  type MockupWarning,
  type MockupModule,
  type MockupName,
  type MockupNode,
  type MockupPageState,
  type MockupSpace,
  type MockupSpec,
  type MockupState,
  type MockupTenant,
} from "./model";
import { type LinkScope, pageGraph, sketchLinks } from "./page-links";
import { leadOf, parentsAtLeads, placePages } from "./places";
import { type ChromeScope, compileDock, compileTopBar } from "./chrome";
import { compileSidebar } from "./sidebar";
import {
  type CompositionDefinitions,
  NO_DEFINITIONS,
} from "../utils/named-compositions";
import {
  type SketchVocabulary,
  sketchVocabulary,
  vocabularyReader,
} from "./sketch-vocabulary";
import { statePageId } from "./page-states";
import { type TenantFixtures, tenantFixtures, tenantIssues } from "./tenancy";
import { tableCaptionIssues } from "./table-title";

export type BlockTypeKind = "unknown" | "block" | "controller";

const STYLE_GROUPS: ReadonlySet<string | undefined> = new Set([
  "appearance",
  "layout",
]);

/**
 * The compiler, asked about one node at a time: the converter's only source
 * of what a mockup can express.
 */
export interface NodeOracle {
  kindOf(type: string): BlockTypeKind;
  /**
   * Whether option `key` of block type `type` is one a block draws the same
   * without it: its schema files it under a style group. An option the type
   * does not declare, or files under no group, is not.
   */
  isStyleOption(type: string, key: string): boolean;
  /**
   * The issues of `node` as the first node of a page converted from a live
   * page and holding `fixtures`, each at a pointer relative to the node.
   */
  issuesOf(node: MockupNode, fixtures: JsonObject): MockupIssue[];
  /** A plausible answer of what block type `type` reads from its `fetchUrl`, null when none is known. */
  sampleOf(type: string): Json;
}

export function openOracle(
  name: MockupName,
  pageId: string,
  definitions: CompositionDefinitions = NO_DEFINITIONS,
): NodeOracle {
  const catalog = readCatalog();
  const vocabulary = sketchVocabulary();
  return {
    kindOf(type) {
      const descriptor = catalog.byType.get(type);
      if (!descriptor) return "unknown";
      return descriptor.controllerArg ? "controller" : "block";
    },
    isStyleOption(type, key) {
      const config = catalog.byType.get(type)?.config;
      const option =
        config && Object.hasOwn(config, key) ? config[key] : undefined;
      return STYLE_GROUPS.has(option?.ui?.group);
    },
    issuesOf(node, fixtures) {
      const scope: PageScope = {
        catalog,
        definitions,
        used: new Set(),
        vocabulary,
        issues: [],
        warnings: [],
        name,
        pageId,
        hostId: pageId,
        fixtures,
        pages: new Map([[pageId, {}]]),
        links: new Set(),
        generatedPages: [],
        ancestors: [],
        answers: fixtureAnswers([]),
        livePage: true,
        paths: {},
      };
      compileNode(node, "", `${ROOT_LAYOUT_PREFIX}0`, scope);
      return scope.issues;
    },
    sampleOf(type) {
      const descriptor = catalog.byType.get(type);
      return descriptor ? sampleAnswer(descriptor) : null;
    },
  };
}

/**
 * `scoped` with the fixtures of each state a page of `spec` writes as an
 * object scoped as its page's: a state changes the rows a page reads, never
 * which entity they are.
 */
function withStateFixtures(
  scoped: TenantFixtures,
  spec: MockupSpec,
): TenantFixtures {
  const all = new Map(scoped);
  for (const page of spec.pages) {
    const own = scoped.get(page.id);
    if (!own || !isJsonObject(page.states)) continue;
    for (const [name, state] of Object.entries(page.states)) {
      if (isJsonObject(state)) all.set(statePageId(page.id, name), own);
    }
  }
  return all;
}

/**
 * `pages` with the space each is in, when the spec has spaces: the one its
 * spec page names, else the one of the page a generated form page hangs from,
 * else the first.
 */
function withSpaces(
  pages: MockupPageState[],
  spec: MockupSpec,
): MockupPageState[] {
  const first = spec.spaces?.[0]?.id;
  if (first === undefined) return pages;
  const written = new Map(spec.pages.map((page) => [page.id, page.space]));
  const spaceOf = (page: MockupPageState) =>
    written.get(page.id) ??
    (page.generated && page.parent !== undefined
      ? written.get(page.parent)
      : undefined) ??
    first;
  return pages.map((page) => ({ ...page, space: spaceOf(page) }));
}

/** A spec compiled for the viewer. */
export interface CompiledSpec {
  title?: string;
  spaces?: MockupSpace[];
  categories?: MockupCategory[];
  sidebar?: MockupState["sidebar"];
  topBar?: MockupState["topBar"];
  dock?: MockupState["dock"];
  modules?: MockupModule[];
  entities?: MockupEntityState[];
  tenants?: MockupTenant[];
  /** `data.connection` of the spec. */
  connection?: string;
  /** The dashboard's real settings, read from the registries. */
  settings?: RegisteredSettings;
  /** The pages the installed modules own, read from the registries. */
  modulePages?: RegisteredPage[];
  /** The custom components the project's modules register. */
  moduleComponents?: MockupModuleComponent[];
  /** The catalog modules the mockup lacks: neither run by the project nor listed by the spec. */
  absentModules?: string[];
  pages: MockupPageState[];
  /** The spec's flows, each step checked against `pages`; absent when it has none. */
  flows?: MockupState["flows"];
  /** Each spec page's fixtures, keyed by page id. */
  fixtures: Map<string, JsonObject>;
  /** The fixtures that answer the rows of a tenant-scoped entity, by page id. */
  tenantFixtures: TenantFixtures;
  issues: MockupIssue[];
  /** What the spec likely does not show as meant; the viewer draws it anyway. */
  warnings: MockupWarning[];
  /** The named compositions its Composition blocks use, each once. */
  uses: string[];
}

/** What {@link compileSpec} reads besides the spec; each field is optional. */
export interface CompileSpecOptions {
  /** Anchors the dates a `$generate` fixture makes up: the last 30 days before it. Defaults to now. */
  now?: number;
  /** The pages the project registers that the spec extends; a page it extends that `live` lacks is drawn from the extending pages alone. */
  live?: ReadonlyMap<string, RegisteredPage>;
  /** The named compositions its Composition blocks may use. */
  definitions?: CompositionDefinitions;
  /** The ids of the catalog modules the project runs: a page extending one of theirs is listed in the module's root, as one extending a module the spec lists is. */
  installed?: readonly string[];
  /** The custom components a node may draw by its `componentName`, which the spec of a person may not: each is drawn on its options, with no block type behind it; without it, such a node is an unknown block. */
  moduleComponents?: ReadonlySet<string>;
  /** The vocabulary of the project's design system its sketches read. Defaults to the one `design/` holds now, read and compiled at each call. */
  vocabulary?: SketchVocabulary;
}

/**
 * Compiles a parsed spec against the block types registered now, placing pages
 * by its `modules` without checking them against the catalog or runtime: see
 * {@link compileSpecWithModules}. Lenient: a node whose options break its
 * schema, or whose type is unknown, is still emitted, and its issues are
 * listed. A sketch that reads a variable outside the public variables of the
 * project's design system, or writes a literal colour, is drawn with a
 * warning.
 */
export function compileSpec(
  name: MockupName,
  spec: MockupSpec,
  options: CompileSpecOptions = {},
): CompiledSpec {
  const {
    now = Date.now(),
    live = new Map<string, RegisteredPage>(),
    definitions = NO_DEFINITIONS,
    installed = [],
    moduleComponents,
    vocabulary = sketchVocabulary(),
  } = options;
  const pages: SpecPage[] = parentsAtLeads(
    spec.pages.map((page, index) => ({
      ...page,
      pointer: `/pages/${index}`,
    })),
  );
  const entries = placePages([...(spec.modules ?? []), ...installed], pages);
  const fixtures = new Map(
    pages.map((page) => [
      page.id,
      materializeFixtures(name, page.id, page.fixtures ?? {}, now),
    ]),
  );
  const catalog = readCatalog();
  const issues: MockupIssue[] = [];
  const warnings: MockupWarning[] = [];
  const graph = pageGraph(entries.map((entry) => leadOf(entry)));
  const targets: LinkScope = {
    name,
    pageId: "",
    issues,
    pages: graph,
    links: new Set(),
  };
  const chrome: ChromeScope = {
    issues,
    targets,
    links: sketchLinks(targets),
    drawn: vocabularyReader({ warnings, vocabulary }),
  };
  const scope: SpecScope = {
    catalog,
    definitions,
    used: new Set(),
    vocabulary,
    issues,
    warnings,
    name,
    layouts: compileLayouts(spec.layouts ?? [], chrome),
    graph,
    written: pageGraph(spec.pages),
    trees: new Map(spec.pages.map((page) => [page.id, page.tree])),
    fixtures,
    now,
    live,
    generated: [],
    answers: fixtureAnswers(
      entries.map((entry) =>
        entry.kind === "page"
          ? { pages: [entry.page], blocks: [] }
          : {
              pages: entry.pages,
              blocks: live.get(entry.target)?.components ?? [],
            },
      ),
    ),
    ...(moduleComponents && { moduleComponents }),
  };
  const compiled = entries.map((entry) => compileEntry(entry, scope));
  compiled.push(...scope.generated);
  const entities = compileEntities(spec);
  const flows = compileFlows(spec.flows, compiled);
  return {
    title: spec.title,
    spaces: spec.spaces,
    categories: spec.categories,
    ...compileSidebar(spec.sidebar, chrome),
    ...(spec.topBar &&
      spec.topBar.actions.length > 0 && {
        topBar: compileTopBar(spec.topBar, chrome),
      }),
    ...(spec.dock &&
      spec.dock.widgets.length > 0 && { dock: compileDock(spec.dock, chrome) }),
    ...(entities && { entities }),
    ...(spec.fixtures && { tenants: spec.fixtures.tenants }),
    ...(spec.data && { connection: spec.data.connection }),
    pages: withSpaces(compiled, spec),
    ...(flows.flows && { flows: flows.flows }),
    fixtures,
    tenantFixtures: withStateFixtures(tenantFixtures(spec), spec),
    issues: [
      ...scope.issues,
      ...tableCaptionIssues(spec),
      ...formPageModeIssues(spec),
      ...readOnlyConnectionIssues(spec),
      ...entityIssues(spec),
      ...tenantIssues(spec),
      ...stampedIdIssues(spec),
    ],
    warnings: [
      ...pageDescriptionWarnings(spec),
      ...entityWarnings(spec),
      ...scope.warnings,
      ...scope.answers.warnings,
      ...flows.warnings,
    ],
    uses: [...scope.used].sort(),
  };
}
