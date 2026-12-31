import { createHash } from "node:crypto";
import { z } from "zod";
import { MOCKUP_API } from "./fixtures";
import {
  fixtureForTenant,
  isJsonObject,
  type Json,
  type JsonObject,
  type MockupName,
  type MockupNode,
  type MockupPageState,
} from "./model";
import { statePageId } from "./page-states";
import type { TenantFixtures } from "./tenancy";

/**
 * The fixtures one page's compiled tree reads, as one answer: each key is the
 * fixture route the tree names, `/api/mockup/<name>[/tenants/<tenant>]/pages/<page>/fixtures/<key>`
 * without a suffix or a query, and each value is that fixture as the tenant
 * sees it. A fixture the tree names and no page holds has no entry.
 */
export type FixtureBatch = Record<string, Json>;

/** A fixture a tree reads: the page that holds it and its key. */
interface FixtureRef {
  pageId: string;
  key: string;
}

/** A batch as the route sends it: its JSON text, and its strong ETag. */
export interface FixtureBatchAnswer {
  body: string;
  etag: string;
  /**
   * What the page's batch route holds after `?v=`: the digest, and, when the
   * page reads a fixture of a tenant-scoped entity, the digest of which
   * fixtures those are. A tenant sees another batch when an entity becomes
   * tenant-scoped or stops being so, though the rows, and so the digest of
   * the batch no tenant is given, did not move.
   */
  version: string;
}

/** What a compiled mockup holds that its fixture batches are read from and kept in. */
export interface BatchSource {
  /** Each page's fixtures, keyed by page id. */
  fixtures: ReadonlyMap<string, JsonObject>;
  /** The fixtures that answer the rows of a tenant-scoped entity, by page id. */
  tenantFixtures: TenantFixtures;
  /** The batches built so far, by tenant and page. */
  batches: Map<string, FixtureBatchAnswer>;
}

const REF_PATTERN = /^([^/?#]+)\/fixtures\/([^/?#]+)/;

const textSchema = z.string();

function visitJson(value: Json, visit: (text: string) => void): void {
  const text = textSchema.safeParse(value);
  if (text.success) visit(text.data);
  else if (Array.isArray(value)) {
    for (const entry of value) visitJson(entry, visit);
  } else if (isJsonObject(value)) {
    for (const entry of Object.values(value)) visitJson(entry, visit);
  }
}

function visitNode(node: MockupNode, visit: (text: string) => void): void {
  if (node.options) visitJson(node.options, visit);
  for (const child of node.children ?? []) visitNode(child, visit);
}

/**
 * Where the pages of a mockup are served: as they are now, or, with `seq`, as
 * that version of the mockup had them.
 */
export interface PagesRoute {
  name: MockupName;
  seq?: number;
}

/** The route the fixture routes of the pages of `route` stand under, with a slash at its end. */
function pagesPrefixOf({ name, seq }: PagesRoute): string {
  return seq === undefined
    ? `${MOCKUP_API}/${name}/pages/`
    : `${MOCKUP_API}/${name}/history/${seq}/pages/`;
}

/**
 * Every fixture the compiled `tree` of a page of `route` names, each once, in
 * the order the tree first names them. A string names one when it starts at
 * the mockup's fixture routes, as the compiler writes them and as the viewer
 * moves them under a tenant.
 */
function fixtureRefsOf(
  route: PagesRoute,
  tree: readonly MockupNode[],
): FixtureRef[] {
  const prefix = pagesPrefixOf(route);
  const found = new Map<string, FixtureRef>();
  const visit = (text: string) => {
    if (!text.startsWith(prefix)) return;
    const match = REF_PATTERN.exec(text.slice(prefix.length));
    if (!match) return;
    const [, pageId, key] = match;
    found.set(`${pageId}/${key}`, { pageId, key });
  };
  for (const node of tree) visitNode(node, visit);
  return [...found.values()];
}

/** The route {@link FixtureBatch} names the fixture `key` of `pageId` by, as `tenant` sees it when one is given. */
function batchKeyOf(
  route: PagesRoute,
  pageId: string,
  key: string,
  tenant?: string,
): string {
  const prefix =
    tenant === undefined
      ? pagesPrefixOf(route)
      : `${MOCKUP_API}/${route.name}/tenants/${encodeURIComponent(tenant)}/pages/`;
  return `${prefix}${pageId}/fixtures/${key}`;
}

/** The fixture `key` of page `pageId`, or undefined when it holds none; as `tenant` sees it when one is given. */
export function fixtureOf(
  source: Pick<BatchSource, "fixtures" | "tenantFixtures">,
  pageId: string,
  key: string,
  tenant?: string,
): Json | undefined {
  const fixtures = source.fixtures.get(pageId);
  if (!fixtures || !Object.hasOwn(fixtures, key)) return undefined;
  const scoped = source.tenantFixtures.get(pageId)?.has(key) === true;
  return fixtureForTenant(fixtures[key], scoped, tenant);
}

/** The digest of `text`. */
function digestOf(text: string): string {
  return createHash("sha256").update(text).digest("base64url");
}

/** How much of the digest of the scoped fixtures a route version keeps. */
const SCOPE_DIGEST_LENGTH = 12;

function answerOf(
  batch: FixtureBatch,
  scoped: readonly string[],
): FixtureBatchAnswer {
  const body = JSON.stringify(batch);
  const digest = digestOf(body);
  const version =
    scoped.length === 0
      ? digest
      : `${digest}.${digestOf(JSON.stringify(scoped)).slice(0, SCOPE_DIGEST_LENGTH)}`;
  return { body, etag: `"${digest}"`, version };
}

/** The fixtures a page's tree names, and which of them a tenant sees only its own rows of. */
interface BatchRead {
  batch: FixtureBatch;
  /** Each tenant-scoped fixture, as `<page>/<key>`. */
  scoped: string[];
}

/**
 * The fixtures `page`'s tree names, as {@link FixtureBatch} keeps them, as
 * `tenant` sees them when one is given.
 */
export function readBatch(
  route: PagesRoute,
  source: Pick<BatchSource, "fixtures" | "tenantFixtures">,
  page: Pick<MockupPageState, "tree">,
  tenant?: string,
): BatchRead {
  const batch: FixtureBatch = {};
  const scoped: string[] = [];
  for (const ref of fixtureRefsOf(route, page.tree)) {
    const fixture = fixtureOf(source, ref.pageId, ref.key, tenant);
    if (fixture === undefined) continue;
    batch[batchKeyOf(route, ref.pageId, ref.key, tenant)] = fixture;
    if (source.tenantFixtures.get(ref.pageId)?.has(ref.key) === true) {
      scoped.push(`${ref.pageId}/${ref.key}`);
    }
  }
  return { batch, scoped };
}

/**
 * The batch of `page`, as `tenant` sees it when one is given: every fixture
 * its trees name. Built once per page and tenant for as long as `source`
 * stands.
 */
export function batchOf(
  route: PagesRoute,
  source: BatchSource,
  page: BatchPage,
  tenant?: string,
): FixtureBatchAnswer {
  const cacheKey = JSON.stringify([tenant, page.id]);
  const cached = source.batches.get(cacheKey);
  if (cached) return cached;
  const { batch, scoped } = readBatch(route, source, page, tenant);
  const answer = answerOf(batch, scoped);
  source.batches.set(cacheKey, answer);
  return answer;
}

/** What a batch is read from: the id of its route and the tree it draws. */
type BatchPage = Pick<MockupPageState, "id" | "tree">;

/**
 * The page or the state of a page whose batch route is `id`: a page by its
 * id, a state by its page's id and its name, as {@link statePageId}
 * joins them. Undefined when none is.
 */
export function batchPageOf(
  pages: readonly MockupPageState[],
  id: string,
): BatchPage | undefined {
  const page = pages.find((candidate) => candidate.id === id);
  if (page) return page;
  for (const { id: pageId, states = [] } of pages) {
    const state = states.find(({ name }) => statePageId(pageId, name) === id);
    if (state) return { id, tree: state.tree };
  }
  return undefined;
}

/** The route of the batch of `page` of `route`, or undefined when it reads no fixture. */
function batchRouteOf(
  route: PagesRoute,
  source: BatchSource,
  page: BatchPage,
): string | undefined {
  const { body, version } = batchOf(route, source, page);
  return body === "{}"
    ? undefined
    : `${pagesPrefixOf(route)}${page.id}/fixtures?v=${version}`;
}

/**
 * `pages` with each page and each state that reads a fixture holding the
 * route of its batch, `?v=` the version of its content
 * ({@link FixtureBatchAnswer.version}): another page object when what it
 * reads, or which of it a tenant sees, changed, and a route a cache can keep
 * for as long as it stays.
 */
export function withBatchRoutes(
  route: PagesRoute,
  source: BatchSource,
  pages: readonly MockupPageState[],
): MockupPageState[] {
  return pages.map((page) => {
    const fixtures = batchRouteOf(route, source, page);
    const states = page.states?.map((state) => {
      const stateRoute = batchRouteOf(route, source, {
        id: statePageId(page.id, state.name),
        tree: state.tree,
      });
      return stateRoute === undefined
        ? state
        : { ...state, fixtures: stateRoute };
    });
    return {
      ...page,
      ...(fixtures !== undefined && { fixtures }),
      ...(states && { states }),
    };
  });
}
