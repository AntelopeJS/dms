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
import type { LiveChild, RegisteredPage } from "../types";
import {
  type ExtensionSlot,
  planExtensions,
  type UnknownAnchor,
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
  MockupWarning,
} from "./model";
import { CUSTOM_PAGE_FIELDS } from "./model";
import { headerActionLinks, type LinkedPage, sketchLinks } from "./page-links";
import { leadOf, type PlacedEntry, type PlacedExtension } from "./places";
import { compileSketchPage } from "./sketch";
import { userText } from "./warning-text";

/** A spec page and where it is in the spec: `/pages/<index>`. */
export type SpecPage = MockupSpecPage & { pointer: string };

/** The component name of the layout the real Settings pages are served in. */
const SETTINGS_LAYOUT_COMPONENT = "dms-settings-layout";

/** Whether a page at `place` is drawn in the settings layout: a settings page of the spec, or one that extends a page the project serves in it. */
function isInSettings(
  place: MockupPagePlace,
  target: RegisteredPage | undefined,
): boolean {
  return (
    place.kind === "settings" || target?.layout === SETTINGS_LAYOUT_COMPONENT
  );
}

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
export function ancestorsOf(id: string, graph: PageGraph): string[] {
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
  /** The pages the project registers that the spec extends, by full id. */
  live: ReadonlyMap<string, RegisteredPage>;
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

/** The layout path of the frame's root `index`. */
function rootPath(index: number): string {
  return `${ROOT_LAYOUT_PREFIX}${index}`;
}

/** Where a page's root `index` is drawn: the layout path the frame gives it. */
type RootPaths = (index: number) => string;

/** `page`'s nodes, each root at the layout path `pathOf` gives: a page merged into another one's tree starts after the nodes before it. */
function compileTree(
  page: MockupSpecPage,
  pointer: string,
  scope: PageScope,
  pathOf: RootPaths,
): MockupNode[] {
  return page.tree.map((node, index) =>
    compileNode(node, `${pointer}/tree/${index}`, pathOf(index), scope),
  );
}

/** What the generated form pages of a compiled page share with it: the page they hang from, its look and where it lives. */
interface PageHost {
  id: string;
  options: MockupPageOptions;
  place: MockupPagePlace;
  /** Whether it is drawn in the settings layout, as {@link isInSettings} decides. */
  inSettings: boolean;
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
 * each root at the layout path `pathOf` gives it. The issues and
 * warnings are the fixture side's alone: both sides share every node. The generated form pages
 * its tables open join the spec's, hanging from `host`.
 */
function compileBody(
  page: SpecPage,
  host: PageHost,
  spec: SpecScope,
  pathOf: RootPaths,
): PageBody {
  const scope = scopeOf(page, spec, spec);
  const isCustom = page.custom === true;
  const tree = isCustom
    ? compileCustomPage(page, page.pointer, scope)
    : compileTree(page, page.pointer, scope, pathOf);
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
      ...(host.inSettings && { layout: SETTINGS_LAYOUT_STATE }),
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
      pathOf,
    );
  }
  return body;
}

/** What a page's header shows of it. */
type PageTitles = Pick<MockupSpecPage, "title" | "icon" | "description">;

/**
 * The state of `lead`'s page, drawn from `body`, with the header buttons and
 * the options `lead` writes. Its title, icon and description are `titles`'s,
 * `lead`'s own by default.
 */
function pageState(
  lead: SpecPage,
  host: PageHost,
  body: PageBody,
  spec: SpecScope,
  titles: PageTitles = lead,
): MockupPageState {
  const state: MockupPageState = {
    id: lead.id,
    title: titles.title,
    place: host.place,
    options: lead.options ?? {},
    links: [...spec.graph.keys()].filter((id) => body.links.has(id)),
    tree: body.tree,
    paths: body.paths,
  };
  if (body.realTree) state.realTree = body.realTree;
  if (body.route) state.route = body.route;
  if (lead.menu === false) state.menu = false;
  if (lead.parent !== undefined) state.parent = lead.parent;
  if (titles.icon !== undefined) state.icon = titles.icon;
  if (titles.description !== undefined) {
    state.description = titles.description;
  }
  if (body.headerActions) state.headerActions = body.headerActions;
  const layout = layoutStateOf(lead.layout, host.inSettings, spec.layouts);
  if (layout) state.layout = layout;
  return state;
}

/** The page the viewer draws for a spec page that stands alone. */
function compilePage(
  page: SpecPage,
  place: MockupPagePlace,
  spec: SpecScope,
): MockupPageState {
  const host: PageHost = {
    id: page.id,
    options: page.options ?? {},
    place,
    inSettings: isInSettings(place, undefined),
  };
  const state = pageState(
    page,
    host,
    compileBody(page, host, spec, rootPath),
    spec,
  );
  if (page.custom === true) state.custom = true;
  if (place.kind === "app" && page.category !== undefined) {
    state.category = page.category;
  }
  if (page.livePage) state.livePage = { ref: page.livePage.ref };
  return state;
}

/** The key a mockup root nested in a real block has among that block's children: no real component key is prefixed so. */
function nestedRootId(page: SpecPage, index: number): string {
  return `ext-${page.id}-${index}`;
}

/** The real block `block` of `target` as a node of the viewer's tree, with the nodes drawn among its children. */
function liveNode(
  block: LiveChild,
  target: RegisteredPage,
  children: MockupNode[],
): MockupNode {
  return {
    componentName: block.componentName,
    ...(block.options !== undefined && { options: block.options }),
    ...(children.length > 0 && { children }),
    id: block.id,
    ...(block.slot !== undefined && { slot: block.slot }),
    ...(block.colSpan !== undefined && { colSpan: block.colSpan }),
    live: { page: target.id, api: target.api, key: block.id },
  };
}

/** The warning of a page whose `before` or `after` names a block the target does not declare: one it lacks, or one only another module injects. */
function unknownAnchorWarning(
  target: string,
  { page, side, anchor, known }: UnknownAnchor<SpecPage>,
): MockupWarning {
  const path = `${page.pointer}/${side}`;
  const offered = known.length > 0 ? known.join(", ") : "none";
  const outcome = anchor.includes(".")
    ? "a running page drops the blocks anchored on a nested block it does not declare, so the built page would not draw them; the viewer draws them at the end of the page"
    : "a running page appends the blocks at its end, where the viewer draws them";
  return {
    path,
    message: `${side} "${anchor}" names no block ${target} declares: ${outcome}. The blocks it declares here are ${offered}`,
    fix:
      known.length > 0
        ? `set ${side} to one of ${known.join(", ")}, such as { "op": "replace", "path": "${path}", "value": "${known[0]}" }`
        : `remove it, { "op": "remove", "path": "${path}" }`,
    ...userText(
      `${anchor.includes(".") ? "Nested anchor" : "Anchor"} "${anchor}" names no block`,
      known.length > 0 ? "Name a block the page declares" : "Remove it",
    ),
  };
}

/** The warning of a page that extends a page no running module registers. */
function unregisteredTargetWarning(
  target: string,
  page: SpecPage,
): MockupWarning {
  const path = `${page.pointer}/extends`;
  return {
    path,
    message: `extends "${target}", which no running module registers: the viewer draws the page's blocks alone`,
    fix: `install the module that registers ${target}, or name a page the project has, { "op": "replace", "path": "${path}", "value": "<full page id>" }`,
    ...userText(
      `Page ${target} is not installed`,
      "Install the module or pick a page",
    ),
  };
}

/** What drawing an extended page counts: the frame's next root, and the body of each spec page drawn. */
interface Drawing {
  roots: number;
  bodies: PageBody[];
}

/** The nodes of a part of an extended page: on its fixtures, and on its live routes. */
interface Drawn {
  tree: MockupNode[];
  real: MockupNode[];
}

/**
 * The page of an existing page the spec extends, drawn once: the target's
 * real blocks, read from the registry, with the blocks of each extending page
 * inserted where {@link planExtensions} puts them, each compiled on its own
 * fixtures and spec pointers. The first of the extending pages in the spec
 * leads: its id and header buttons are the page's, its category lists it in
 * the app's menu, and its title, icon and description are the target's.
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
  const target = spec.live.get(entry.target);
  const host: PageHost = {
    id: lead.id,
    options: lead.options ?? {},
    place,
    inSettings: isInSettings(place, target),
  };
  const plan = planExtensions(target, entry.pages);
  spec.warnings.push(
    ...plan.unknown.map((unknown) =>
      unknownAnchorWarning(entry.target, unknown),
    ),
  );
  if (!target) {
    spec.warnings.push(
      ...entry.pages.map((page) =>
        unregisteredTargetWarning(entry.target, page),
      ),
    );
  }
  const drawing: Drawing = { roots: 0, bodies: [] };
  const drawPage = (page: SpecPage, parent: string | undefined): Drawn => {
    const first = drawing.roots;
    const body = compileBody(
      page,
      host,
      spec,
      parent === undefined
        ? (index) => rootPath(first + index)
        : (index) => `${parent}.${nestedRootId(page, index)}`,
    );
    drawing.bodies.push(body);
    const placed = (nodes: MockupNode[]): MockupNode[] =>
      parent === undefined
        ? nodes
        : nodes.map((node, index) => ({
            ...node,
            id: nestedRootId(page, index),
          }));
    if (parent === undefined) drawing.roots += body.roots;
    return {
      tree: placed(body.tree),
      real: placed(body.realTree ?? body.tree),
    };
  };
  const drawSlots = (
    slots: readonly ExtensionSlot<SpecPage>[],
    parent: string | undefined,
  ): Drawn => {
    const drawn: Drawn = { tree: [], real: [] };
    for (const slot of slots) {
      const part =
        slot.kind === "page"
          ? drawPage(slot.page, parent)
          : drawBlock(slot.block, slot.slots, parent);
      drawn.tree.push(...part.tree);
      drawn.real.push(...part.real);
    }
    return drawn;
  };
  const drawBlock = (
    block: LiveChild,
    slots: readonly ExtensionSlot<SpecPage>[],
    parent: string | undefined,
  ): Drawn => {
    const path =
      parent === undefined
        ? rootPath(drawing.roots++)
        : `${parent}.${block.id}`;
    const children = drawSlots(slots, path);
    return {
      tree: target ? [liveNode(block, target, children.tree)] : [],
      real: target ? [liveNode(block, target, children.real)] : [],
    };
  };
  const { tree, real } = drawSlots(plan.slots, undefined);
  const merged: PageBody = {
    tree,
    links: new Set(drawing.bodies.flatMap((body) => [...body.links])),
    paths: Object.fromEntries(
      drawing.bodies.flatMap((body) => Object.entries(body.paths)),
    ),
    roots: drawing.roots,
  };
  if (drawing.bodies.some((body) => body.realTree)) merged.realTree = real;
  const state = pageState(lead, host, merged, spec, target ?? lead);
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
