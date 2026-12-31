import { z } from "zod";
import type {
  Json,
  JsonObject,
  MockupHeaderAction,
  MockupIssue,
  MockupName,
  MockupSpecPage,
} from "./model";
import {
  jsonObjectSchema,
  jsonPointer,
  PAGE_LINK_PREFIX,
  pageIdSchema,
} from "./model";
import type { SketchLinks } from "./sketch";
import { userText } from "./warning-text";

/** The Studio's list of the project's mockups; every page of the Studio is under it. */
const STUDIO_PATH = "/studio";

/** The path of the viewer of the mockup `name`, in the Studio. */
export function mockupViewerPath(name: string): string {
  return `${STUDIO_PATH}/${encodeURIComponent(name)}`;
}

/**
 * The URL of the viewer of the mockup `name`, with `query` (already encoded,
 * without its `?`) naming what it shows: `page` the page, `record` the row.
 */
export function mockupViewerUrl(name: string, query: string): string {
  return `${mockupViewerPath(name)}?${query}`;
}

/** The viewer's query naming the row a page with a route shows. */
const RECORD_QUERY = "record";

/** The viewer's query naming the state a page is drawn in. */
const STATE_QUERY = "state";

/** The id of the spec page `value` names, when it is a `page:<id>` link. */
export function pageLinkTarget(value: Json | undefined): string | undefined {
  const parsed = z.string().startsWith(PAGE_LINK_PREFIX).safeParse(value);
  return parsed.success
    ? parsed.data.slice(PAGE_LINK_PREFIX.length)
    : undefined;
}

/**
 * The viewer's URL of a page of the mockup, with the row it shows when
 * `record` is given. `record` may be a route token (`{{row._id}}`) the block
 * fills, so it is written as it stands; a mockup name and a page id never
 * need encoding.
 */
export function pageLinkUrl(
  name: MockupName,
  pageId: string,
  record?: string,
): string {
  const query = `page=${pageId}`;
  return mockupViewerUrl(
    name,
    record === undefined ? query : `${query}&${RECORD_QUERY}=${record}`,
  );
}

/** A page a link may name: its parent, and its route parameter without the colon. */
export interface LinkedPage {
  parent?: string;
  param?: string;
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

/** The page a node is compiled on, as far as its links go. */
export interface LinkScope {
  name: MockupName;
  pageId: string;
  issues: MockupIssue[];
  /** Every page the viewer draws, keyed by id (pages merged into another extension are omitted). */
  pages: ReadonlyMap<string, LinkedPage>;
  /** The ids of the pages the page links to, filled as its nodes compile. */
  links: Set<string>;
}

/**
 * The row a link to `target` passes: the row's own id from a row of a table
 * (`row`), when the target has a route to take it. The viewer opens a page's
 * sub-page on the page's own row itself.
 */
function recordFor(
  scope: LinkScope,
  target: string,
  row: string | undefined,
): string | undefined {
  return scope.pages.get(target)?.param === undefined ? undefined : row;
}

/**
 * The viewer's URL of the page `target` names, written at `pointer`. A page
 * the spec lacks is reported there, and the link still points at it, so the
 * viewer opens its first page.
 */
export function linkTo(
  scope: LinkScope,
  target: string,
  pointer: string,
  row?: string,
): string {
  if (scope.pages.has(target)) scope.links.add(target);
  else {
    scope.issues.push({
      path: pointer,
      message: `no page has the id "${target}": the pages are ${[...scope.pages.keys()].join(", ")}`,
      ...userText(
        `No page has the id "${target}"`,
        "Link to a page of the spec",
      ),
    });
  }
  return pageLinkUrl(scope.name, target, recordFor(scope, target, row));
}

/**
 * The header buttons of the page `scope` compiles, each target's `page:<id>`
 * link turned into the viewer's URL of that page ({@link linkTo}); `pointer`
 * is the page's `headerActions`.
 */
export function headerActionLinks(
  actions: readonly MockupHeaderAction[],
  pointer: string,
  scope: LinkScope,
  states: readonly string[],
): MockupHeaderAction[] {
  return actions.map((action, index) => {
    const { target } = action;
    if (target?.type === "state") {
      const url = stateLinkTo(
        scope,
        target.state,
        states,
        `${pointer}/${index}/target/state`,
      );
      return { ...action, target: { type: "page", url } };
    }
    const page = pageLinkTarget(target?.url);
    if (!target || page === undefined) return action;
    const url = linkTo(scope, page, `${pointer}/${index}/target/url`);
    return { ...action, target: { ...target, url } };
  });
}

/**
 * The viewer's URL of the page `scope` compiles drawn in its state `state`,
 * on the row it shows, written at `pointer`. A state the page lacks is
 * reported there, and the link draws the page.
 */
function stateLinkTo(
  scope: LinkScope,
  state: string,
  states: readonly string[],
  pointer: string,
): string {
  if (!states.includes(state)) {
    scope.issues.push({
      path: pointer,
      message: `the page has no state named "${state}": its states are ${states.join(", ") || "none"}`,
      ...userText(`No state named "${state}"`, "Name a state of the page"),
    });
  }
  const param = scope.pages.get(scope.pageId)?.param;
  const row = param === undefined ? "" : `&${RECORD_QUERY}={{params.${param}}}`;
  return mockupViewerUrl(
    scope.name,
    `page=${scope.pageId}${row}&${STATE_QUERY}=${encodeURIComponent(state)}`,
  );
}

/**
 * The row a sketch's link to `target` passes: the row the page shows, as the
 * route token the preview fills, when `target` is a sub-page of the page that
 * takes a row too, as a detail page's link to its own edit page. Else none.
 */
function sameRow(scope: LinkScope, target: string): string | undefined {
  const param = scope.pages.get(scope.pageId)?.param;
  const page = scope.pages.get(target);
  return param !== undefined &&
    page?.param !== undefined &&
    page.parent === scope.pageId
    ? `{{params.${param}}}`
    : undefined;
}

/**
 * The links of the sketches of the page `scope` compiles: a page id goes to
 * the viewer's URL of that page ({@link linkTo}), passing the row the page
 * shows to its own sub-pages; any other id is none.
 */
export function sketchLinks(scope: LinkScope): SketchLinks {
  return (id, pointer) =>
    pageIdSchema.safeParse(id).success
      ? linkTo(scope, id, pointer, sameRow(scope, id))
      : undefined;
}

/**
 * `value` with every `page:<id>` string, at any depth, rewritten to the
 * viewer's URL of that page ({@link linkTo}); `row` is the token of the row's
 * id a link of a table row passes.
 */
export function rewriteLinks(
  value: Json,
  pointer: string,
  scope: LinkScope,
  row?: string,
): Json {
  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      rewriteLinks(entry, `${pointer}/${index}`, scope, row),
    );
  }
  const object = jsonObjectSchema.safeParse(value);
  if (object.success)
    return rewriteLinkObject(object.data, pointer, scope, row);
  const target = pageLinkTarget(value);
  return target === undefined ? value : linkTo(scope, target, pointer, row);
}

/** {@link rewriteLinks} over the values of an object. */
export function rewriteLinkObject(
  object: JsonObject,
  pointer: string,
  scope: LinkScope,
  row?: string,
): JsonObject {
  return Object.fromEntries(
    Object.entries(object).map(([key, entry]) => [
      key,
      rewriteLinks(entry, `${pointer}${jsonPointer([key])}`, scope, row),
    ]),
  );
}
