import { blockTypeOf } from "./block-catalog";
import { rowWritesOf } from "./data-access";
import { entityFixtureSchema, rowSources } from "./entities";
import {
  ancestorsOf,
  type PageGraph,
  pageGraph,
  pageLinkTarget,
} from "./page-links";
import { fixtureKeyOf } from "./fixtures";
import {
  nodesUnder,
  pageContainerSchema,
  type SpecNode,
} from "./form-page-modes";
import {
  type Json,
  jsonPointer,
  type MockupSpec,
  type MockupSpecPage,
  type MockupWarning,
} from "./model";
import { userText } from "./warning-text";

const TABLE_TYPE = "TableView";
const RESOURCE_FORM_TYPE = "ResourceForm";

/** The form pages of a table a form of its entity may sit on. */
const FORM_PAGES = ["new", "edit", "details"] as const;

type PagesById = ReadonlyMap<string, MockupSpecPage>;

/**
 * The name of the entity the fixture `fetchUrl` names holds, as the page
 * `pageId` reads it: its own fixture, else its nearest ancestor's. Undefined
 * when `fetchUrl` is no fixture reference, no page holds the key, or the
 * fixture is not an entity's rows. The entity may be undeclared: the spec
 * already reports that.
 */
function entityOfFetch(
  pages: PagesById,
  graph: PageGraph,
  pageId: string,
  fetchUrl: Json | undefined,
): string | undefined {
  const key = fixtureKeyOf(fetchUrl);
  if (key === undefined) return undefined;
  for (const id of [pageId, ...ancestorsOf(pageId, graph)]) {
    const fixtures = pages.get(id)?.fixtures;
    if (fixtures !== undefined && Object.hasOwn(fixtures, key)) {
      const read = entityFixtureSchema.safeParse(fixtures[key]);
      return read.success ? read.data.entity : undefined;
    }
  }
  return undefined;
}

/** The entity each page that a table opens on a row, or to add one, shows, by page id: the entity of that table's fixture. */
function rowPageEntities(
  pages: PagesById,
  graph: PageGraph,
  nodes: readonly SpecNode[],
): Map<string, string> {
  const entities = new Map<string, string>();
  for (const { node, page } of nodes) {
    if (blockTypeOf(node) !== TABLE_TYPE) continue;
    const container = pageContainerSchema.safeParse(
      node.options?.formContainer,
    );
    const entity = entityOfFetch(pages, graph, page, node.options?.fetchUrl);
    if (!container.success || entity === undefined) continue;
    for (const kind of FORM_PAGES) {
      const target = pageLinkTarget(container.data.pages[kind]?.urlSlug);
      if (target !== undefined && !entities.has(target)) {
        entities.set(target, entity);
      }
    }
  }
  return entities;
}

function emptyEntityWarnings(spec: MockupSpec): MockupWarning[] {
  const filled = new Set(
    rowSources(spec).flatMap(({ entity, rows }) =>
      rows.length > 0 ? [entity] : [],
    ),
  );
  return Object.keys(spec.entities ?? {}).flatMap((name) => {
    if (filled.has(name)) return [];
    return [
      {
        path: jsonPointer(["entities", name]),
        message: `the entity "${name}" has no rows: it holds none and no page fixture points at it, so the DB explorer lists it empty`,
        fix: `give it rows, { "op": "add", "path": "${jsonPointer(["entities", name, "rows"])}", "value": [{ "id": "<id>" }] }, or point a page fixture { "entity": "${name}", "rows": [...] } at it`,
        ...userText(
          `Entity "${name}" has no rows`,
          "Give it rows, or point a fixture at it",
        ),
      },
    ];
  });
}

function unboundWriterWarnings(spec: MockupSpec): MockupWarning[] {
  if (Object.keys(spec.entities ?? {}).length === 0) return [];
  const pages: PagesById = new Map(spec.pages.map((page) => [page.id, page]));
  const nodes = spec.pages.flatMap((page, index) =>
    page.tree.flatMap((node, at) =>
      nodesUnder(node, page.id, ["pages", index, "tree", at]),
    ),
  );
  const graph = pageGraph(spec.pages);
  const shown = rowPageEntities(pages, graph, nodes);
  return nodes.flatMap(({ node, page, path }) => {
    const writes = rowWritesOf(node);
    if (writes.length === 0) return [];
    const type = blockTypeOf(node);
    const fetchUrl = node.options?.fetchUrl;
    const bound =
      entityOfFetch(pages, graph, page, fetchUrl) ??
      (type === RESOURCE_FORM_TYPE ? shown.get(page) : undefined);
    if (bound !== undefined) return [];
    const pointer = jsonPointer(path);
    const op = fetchUrl === undefined ? "add" : "replace";
    return [
      {
        path: pointer,
        message: `this ${type} writes rows (${writes.join(", ")}) to no entity: its fetchUrl names no fixture of one`,
        fix: `point its fetchUrl at a page fixture { "entity": "<name>", "rows": [...] }, { "op": "${op}", "path": "${pointer}/options/fetchUrl", "value": "fixture:<key>" }`,
        ...userText(
          "A form writes to no entity",
          "Read its fetchUrl from an entity fixture",
        ),
      },
    ];
  });
}

/**
 * The warnings about a spec's entities: one for each entity that holds no
 * rows, its own or a fixture's, so the DB explorer lists it empty; and, once
 * the spec declares an entity, one for each block that writes rows but reads
 * no fixture of an entity, which has none to write to.
 */
export function entityWarnings(spec: MockupSpec): MockupWarning[] {
  return [...emptyEntityWarnings(spec), ...unboundWriterWarnings(spec)];
}
