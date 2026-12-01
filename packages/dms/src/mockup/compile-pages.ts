import {
  type CustomLayouts,
  layoutStateOf,
  SETTINGS_LAYOUT_STATE,
} from "./compile-layouts";
import {
  compileNode,
  type PageScope,
  ROOT_LAYOUT_PREFIX,
} from "./compile-nodes";
import {
  extensionLayout,
  extensionOrder,
  targetPlaceholder,
} from "./extensions";
import type { AncestorFixtures } from "./fixtures";
import type {
  JsonObject,
  MockupHeaderAction,
  MockupName,
  MockupNode,
  MockupPageOptions,
  MockupPagePlace,
  MockupPageState,
  MockupSpecPage,
} from "./model";
import { CUSTOM_PAGE_FIELDS } from "./model";
import { headerActionLinks, type LinkedPage, sketchLinks } from "./page-links";
import { leadOf, type PlacedEntry, type PlacedExtension } from "./places";
import { compileSketchPage } from "./sketch";

/** A spec page and where it is in the spec: `/pages/<index>`. */
export type SpecPage = MockupSpecPage & { pointer: string };

/** A custom page's tree: the one sketch its fields draw, which no spec node holds, so it has no layout path. */
function compileCustomPage(
  page: MockupSpecPage,
  pointer: string,
  scope: PageScope,
): MockupNode[] {
  const fields: JsonObject = {};
  for (const field of CUSTOM_PAGE_FIELDS) {
    const value = page[field];
    if (value !== undefined) fields[field] = value;
  }
  return [compileSketchPage(fields, pointer, scope.issues, sketchLinks(scope))];
}

/** The spec's pages as links and sub-pages see them: each one's parent and route parameter. */
export type PageGraph = ReadonlyMap<string, LinkedPage>;

/** The graph of `pages`, the ones the viewer draws: a page merged into another one is no page to link to. */
export function pageGraph(pages: readonly MockupSpecPage[]): PageGraph {
  return new Map(
    pages.map((page) => [
      page.id,
      {
        ...(page.parent !== undefined && { parent: page.parent }),
        ...(page.route !== undefined && { param: page.route.slice(1) }),
      },
    ]),
  );
}

/** The pages above `id`, nearest first, each once: a loop of parents, which the spec reports, ends the walk. */
function ancestorsOf(id: string, graph: PageGraph): string[] {
  const found: string[] = [];
  for (let at = graph.get(id)?.parent; at !== undefined;) {
    if (at === id || found.includes(at) || !graph.has(at)) break;
    found.push(at);
    at = graph.get(at)?.parent;
  }
  return found;
}

/** What a page is compiled against: its mockup, the spec's pages and the fixtures of each. */
export interface SpecScope extends Pick<
  PageScope,
  "catalog" | "issues" | "warnings" | "answers"
> {
  name: MockupName;
  /** The spec's custom layouts, by id. */
  layouts: CustomLayouts;
  graph: PageGraph;
  fixtures: ReadonlyMap<string, JsonObject>;
  /** The generated form pages the compiled pages' tables open, filled as each page compiles. */
  generated: MockupPageState[];
}

/** The scope of `page`'s nodes: its fixtures, its ancestors' and its links. */
function scopeOf(
  page: MockupSpecPage,
  spec: SpecScope,
  { issues, warnings }: Pick<PageScope, "issues" | "warnings">,
): PageScope {
  const ancestors: AncestorFixtures[] = ancestorsOf(page.id, spec.graph).map(
    (id) => ({ id, fixtures: spec.fixtures.get(id) ?? {} }),
  );
  const param = spec.graph.get(page.id)?.param;
  return {
    catalog: spec.catalog,
    issues,
    warnings,
    name: spec.name,
    pageId: page.id,
    fixtures: spec.fixtures.get(page.id) ?? {},
    pages: spec.graph,
    links: new Set(),
    generatedPages: [],
    ancestors,
    answers: spec.answers,
    ...(param !== undefined && { route: { param } }),
    ...(page.livePage && { livePage: true }),
    paths: {},
  };
}

/** `page`'s nodes, the first drawn as root `firstRoot` of the frame: a page merged into another one's tree starts after the roots before it. */
function compileTree(
  page: MockupSpecPage,
  pointer: string,
  scope: PageScope,
  firstRoot: number,
): MockupNode[] {
  return page.tree.map((node, index) =>
    compileNode(
      node,
      `${pointer}/tree/${index}`,
      `${ROOT_LAYOUT_PREFIX}${firstRoot + index}`,
      scope,
    ),
  );
}

/** What the generated form pages of a compiled page share with it: the page they hang from, its look and where it lives. */
interface PageHost {
  id: string;
  options: MockupPageOptions;
  place: MockupPagePlace;
}

/** What one spec page compiles to, before it is the page the viewer draws or merged into one. */
interface PageBody {
  tree: MockupNode[];
  /** Present when the page has live routes. */
  realTree?: MockupNode[];
  links: ReadonlySet<string>;
  paths: Record<string, string>;
  route?: PageScope["route"];
  /** The header buttons of the page that hosts the header, their page targets as the viewer's URLs. */
  headerActions?: MockupHeaderAction[];
  /** How many roots the frame draws for it. */
  roots: number;
}

/**
 * The page's tree on its fixtures, and on its live routes when it has some,
 * its first root drawn as root `firstRoot` of the frame. The issues and
 * warnings are the fixture side's alone: both sides share every node. The generated form pages
 * its tables open join the spec's, hanging from `host`.
 */
function compileBody(
  page: SpecPage,
  host: PageHost,
  spec: SpecScope,
  firstRoot: number,
): PageBody {
  const scope = scopeOf(page, spec, spec);
  const isCustom = page.custom === true;
  const tree = isCustom
    ? compileCustomPage(page, page.pointer, scope)
    : compileTree(page, page.pointer, scope, firstRoot);
  spec.generated.push(
    ...scope.generatedPages.map((generated): MockupPageState => ({
      id: generated.id,
      title: generated.title,
      description: generated.description,
      place: host.place,
      options: host.options,
      links: [],
      tree: generated.tree,
      paths: {},
      menu: false,
      generated: true,
      parent: host.id,
      ...(generated.route && { route: generated.route }),
      ...(host.place.kind === "settings" && { layout: SETTINGS_LAYOUT_STATE }),
    })),
  );
  const body: PageBody = {
    tree,
    links: scope.links,
    paths: scope.paths,
    roots: tree.length,
    ...(scope.route && { route: scope.route }),
  };
  if (page.headerActions && page.id === host.id) {
    body.headerActions = headerActionLinks(
      page.headerActions,
      `${page.pointer}/headerActions`,
      scope,
    );
  }
  if (page.liveRoutes && !isCustom) {
    body.realTree = compileTree(
      page,
      page.pointer,
      {
        ...scopeOf(page, spec, { issues: [], warnings: [] }),
        routes: page.liveRoutes,
      },
      firstRoot,
    );
  }
  return body;
}

/** The state of `lead`'s page, drawn from `body`, with the header and the options `lead` writes. */
function pageState(
  lead: SpecPage,
  place: MockupPagePlace,
  body: PageBody,
  spec: SpecScope,
): MockupPageState {
  const state: MockupPageState = {
    id: lead.id,
    title: lead.title,
    place,
    options: lead.options ?? {},
    links: [...spec.graph.keys()].filter((id) => body.links.has(id)),
    tree: body.tree,
    paths: body.paths,
  };
  if (body.realTree) state.realTree = body.realTree;
  if (body.route) state.route = body.route;
  if (lead.menu === false) state.menu = false;
  if (lead.parent !== undefined) state.parent = lead.parent;
  if (lead.icon !== undefined) state.icon = lead.icon;
  if (lead.description !== undefined) state.description = lead.description;
  if (body.headerActions) state.headerActions = body.headerActions;
  const layout = layoutStateOf(
    lead.layout,
    place.kind === "settings",
    spec.layouts,
  );
  if (layout) state.layout = layout;
  return state;
}

/** The page the viewer draws for a spec page that stands alone. */
function compilePage(
  page: SpecPage,
  place: MockupPagePlace,
  spec: SpecScope,
): MockupPageState {
  const host = { id: page.id, options: page.options ?? {}, place };
  const state = pageState(page, place, compileBody(page, host, spec, 0), spec);
  if (page.custom === true) state.custom = true;
  if (place.kind === "app" && page.category !== undefined) {
    state.category = page.category;
  }
  if (page.livePage) state.livePage = { ref: page.livePage.ref };
  return state;
}

/**
 * The page of an existing page the spec extends, drawn once: the blocks of
 * each extending page around a placeholder for the target's own blocks, in
 * the order {@link extensionOrder} gives, each compiled on its own fixtures
 * and spec pointers. The first of the extending pages in the spec leads: its
 * id, title and header are the page's, and its category lists it in the app's
 * menu.
 */
function compileExtension(
  entry: PlacedExtension<SpecPage>,
  spec: SpecScope,
): MockupPageState {
  const place: MockupPagePlace = {
    kind: "extension",
    target: entry.target,
    menu: entry.menu,
  };
  const lead = leadOf(entry);
  const host = { id: lead.id, options: lead.options ?? {}, place };
  const { pages, own } = extensionLayout(extensionOrder(entry.pages));
  let firstRoot = 0;
  const bodies = pages.map((page, index) => {
    if (index === own) firstRoot += 1;
    const body = compileBody(page, host, spec, firstRoot);
    firstRoot += body.roots;
    return body;
  });
  const around = (nodes: (body: PageBody) => MockupNode[]): MockupNode[] => {
    const drawn = bodies.flatMap(nodes);
    const at = bodies.slice(0, own).reduce((sum, body) => sum + body.roots, 0);
    return [
      ...drawn.slice(0, at),
      targetPlaceholder(entry.target),
      ...drawn.slice(at),
    ];
  };
  const merged: PageBody = {
    tree: around((body) => body.tree),
    links: new Set(bodies.flatMap((body) => [...body.links])),
    paths: Object.fromEntries(
      bodies.flatMap((body) => Object.entries(body.paths)),
    ),
    roots: bodies.reduce((sum, body) => sum + body.roots, 1),
  };
  if (bodies.some((body) => body.realTree)) {
    merged.realTree = around((body) => body.realTree ?? body.tree);
  }
  const state = pageState(lead, place, merged, spec);
  if (entry.menu === "app" && lead.category !== undefined) {
    state.category = lead.category;
  }
  return state;
}

/** The page the viewer draws for `entry`. */
export function compileEntry(
  entry: PlacedEntry<SpecPage>,
  spec: SpecScope,
): MockupPageState {
  return entry.kind === "page"
    ? compilePage(entry.page, entry.place, spec)
    : compileExtension(entry, spec);
}
