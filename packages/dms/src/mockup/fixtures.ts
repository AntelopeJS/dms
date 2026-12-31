import { z } from "zod";
import { ownValue } from "../utils/own-value";
import type {
  Json,
  JsonObject,
  MockupWarning,
  MockupName,
  MockupNode,
} from "./model";
import { isJsonObject, jsonObjectSchema, jsonPointer } from "./model";
import { type LinkScope, linkTo, pageLinkTarget } from "./page-links";
import { userText } from "./warning-text";

/** Where the mockup API is served. */
export const MOCKUP_API = "/api/mockup";

const FIXTURE_PREFIX = "fixture:";

/** The route answering the fixture `key` of a page. */
export function fixtureUrl(
  name: MockupName,
  pageId: string,
  key: string,
): string {
  return `${MOCKUP_API}/${name}/pages/${pageId}/fixtures/${key}`;
}

/** The fixture key `value` names, when it is a `fixture:<key>` reference. */
export function fixtureKeyOf(value: Json | undefined): string | undefined {
  const parsed = z.string().startsWith(FIXTURE_PREFIX).safeParse(value);
  return parsed.success ? parsed.data.slice(FIXTURE_PREFIX.length) : undefined;
}

/** A page whose fixtures a sub-page reads: its id and its fixtures. */
export interface AncestorFixtures {
  id: string;
  fixtures: JsonObject;
  /** The `rowIdKey` of the table that opens the sub-page on one of its rows, when it sets one, by the key of the fixture it lists. */
  rowIdKeys: ReadonlyMap<string, string | undefined>;
}

/**
 * A page the mockup draws for a table that opens its forms on generated
 * pages, as the real `TableView` registers them: a sub-page of the table's
 * page, holding the generated form.
 */
export interface GeneratedPage {
  id: string;
  title: string;
  description: string;
  /** The row it shows, when it opens on one: the parameter of its route, and the id of the row it shows while no link names one. */
  route?: { param: string; sample?: string };
  tree: MockupNode[];
}

/** The page a node is compiled on: where its fixture references and its links point. */
export interface FixtureScope extends LinkScope {
  /** The page the viewer draws the nodes on: `pageId`, or the lead of the pages extending one target. */
  hostId: string;
  /** The id the page's own fixtures are served under, set while one of its states compiles: `pageId` when absent. */
  fixturePage?: string;
  /** What the page's nodes likely do not show as meant, filled as they compile. */
  warnings: MockupWarning[];
  fixtures: JsonObject;
  /** The generated form pages the page's tables open, filled as its nodes compile. */
  generatedPages: GeneratedPage[];
  /**
   * The page's ancestors, nearest first: a fixture key the page lacks is read
   * from the first one holding it.
   */
  ancestors: readonly AncestorFixtures[];
  /**
   * The page's route, when it has one: its parameter, without the colon, and
   * `sample`, the id of the first row of the first ancestor's rows it reads.
   * An ancestor's rows are read one row at a time.
   */
  route?: { param: string; sample?: string };
  /**
   * Set when the page stands for a live page: with no `route`, its
   * parameters are those of the live page's route, which the spec does not
   * state.
   */
  livePage?: true;
}

export type DataKind = "fixture" | "rows";

const ROWS_SUFFIX = "/rows";

/** The route answering the first row of a fixture's rows, or an empty record while it holds none. */
const FIRST_SUFFIX = "/first";

/** The route answering one row of a fixture's rows, by `?id=`. */
const RECORD_SUFFIX = "/record";

/** The keys a row's id is read from, in order. */
const ROW_ID_KEYS = ["_id", "id"] as const;

const rowIdSchema = z.union([z.string(), z.number()]);

/** The id of `row`, read at `key` when given, else its `_id` or `id`, as text. */
export function rowIdAt(
  row: JsonObject | undefined,
  key?: string,
): string | undefined {
  for (const candidate of key === undefined ? ROW_ID_KEYS : [key]) {
    const id = rowIdSchema.safeParse(
      row ? ownValue(row, candidate) : undefined,
    );
    if (id.success) return String(id.data);
  }
  return undefined;
}

/** The row of `rows` whose id is `id`, read as {@link rowIdAt} reads it. */
export function findRow(
  rows: readonly JsonObject[],
  id: string,
  key?: string,
): JsonObject | undefined {
  return rows.find((row) => rowIdAt(row, key) === id);
}

/** The query naming the row whose id, read at `rowIdKey` as {@link rowIdAt} reads it, is `{{params.<param>}}`. */
export function rowQuery(param: string, rowIdKey?: string): string {
  const key =
    rowIdKey === undefined ? "" : `&key=${encodeURIComponent(rowIdKey)}`;
  return `?id={{params.${param}}}${key}`;
}

/** The route answering the row of the fixture `key` of a page that {@link rowQuery} names. */
export function recordUrl(
  name: MockupName,
  pageId: string,
  key: string,
  param: string,
  rowIdKey?: string,
): string {
  return `${fixtureUrl(name, pageId, key)}${RECORD_SUFFIX}${rowQuery(param, rowIdKey)}`;
}

/** The block types that read their `fetchUrl` as one record. */
export const FORM_TYPES: ReadonlySet<string> = new Set([
  "Form",
  "ResourceForm",
]);

/**
 * The route a form reads its record from when it names the fixture `key`: the
 * first row of the fixture's rows, as the spec check reads it, for a fixture
 * that is a rows list the page reads whole. Undefined for any other fixture,
 * which the form reads as it is.
 */
function firstRowUrl(scope: FixtureScope, key: string): string | undefined {
  const source = fixtureSource(scope, key);
  if (!source || rowsReadOneByOne(scope, source)) return undefined;
  return isRows(source.value)
    ? `${dataUrl(scope, key, "fixture")}${FIRST_SUFFIX}`
    : undefined;
}

/**
 * The compiled `options` of a form whose spec wrote `fetchUrl`, reading the
 * first row of the fixture it names when that fixture is a rows list the page
 * reads whole (see {@link FORM_TYPES}).
 */
export function readingFirstRow(
  fetchUrl: Json | undefined,
  options: JsonObject,
  scope: FixtureScope,
): JsonObject {
  const key = fixtureKeyOf(fetchUrl);
  const url = key === undefined ? undefined : firstRowUrl(scope, key);
  return url === undefined ? options : { ...options, fetchUrl: url };
}

/** The fixture `key` a page reads, and the page holding it: its own, else its nearest ancestor holding it. */
export interface FixtureSource {
  pageId: string;
  value: Json;
  /** The key a row's id is read at, when the table that opens the page names one. */
  rowIdKey?: string;
}

/** Where the fixture `key` a page names is held, or undefined when neither it nor an ancestor holds it. */
export function fixtureSource(
  scope: FixtureScope,
  key: string,
): FixtureSource | undefined {
  const own = ownValue(scope.fixtures, key);
  if (own !== undefined) {
    return { pageId: scope.fixturePage ?? scope.pageId, value: own };
  }
  for (const page of scope.ancestors) {
    const inherited = ownValue(page.fixtures, key);
    if (inherited !== undefined) {
      const rowIdKey = page.rowIdKeys.get(key);
      return { pageId: page.id, value: inherited, rowIdKey };
    }
  }
  return undefined;
}

/**
 * The URL a block reads the fixture `key` from: the mockup's fixture route.
 */
export function dataUrl(
  scope: FixtureScope,
  key: string,
  kind: DataKind,
): string {
  const pageId = fixtureSource(scope, key)?.pageId ?? scope.pageId;
  const url = fixtureUrl(scope.name, pageId, key);
  return kind === "rows" ? `${url}${ROWS_SUFFIX}` : url;
}

/**
 * The fixture `key` the page reads, its own or an ancestor's, reporting it at
 * `pointer` when neither holds it.
 */
export function checkFixture(
  scope: FixtureScope,
  key: string,
  pointer: string,
): FixtureSource | undefined {
  const source = fixtureSource(scope, key);
  if (source) return source;
  scope.issues.push({
    path: pointer,
    message: scope.ancestors.length
      ? `neither the page nor its parents have a fixture named "${key}"`
      : `the page has no fixture named "${key}"`,
    ...userText(
      `No fixture named "${key}"`,
      "Add the fixture, or read another",
    ),
  });
  return undefined;
}

/**
 * The rows of `source` when the page reads them one row at a time: an
 * ancestor's rows read on a page with a route answer the one row its
 * parameter names, the first of them while no link names one.
 */
export function rowsReadOneByOne(
  scope: FixtureScope,
  source: FixtureSource,
): JsonObject[] | undefined {
  return source.pageId !== (scope.fixturePage ?? scope.pageId) && scope.route
    ? parseRows(source.value)
    : undefined;
}

/**
 * The route a `fixture:<key>` option reads: the fixture's, or the one row
 * {@link rowsReadOneByOne} names.
 */
function fixtureRoute(
  scope: FixtureScope,
  key: string,
  pointer: string,
): string {
  const source = checkFixture(scope, key, pointer);
  const rows = source && rowsReadOneByOne(scope, source);
  if (!source || !rows || !scope.route) return dataUrl(scope, key, "fixture");
  const { pageId, rowIdKey } = source;
  scope.route.sample ??= rowIdAt(rows[0], rowIdKey);
  return recordUrl(scope.name, pageId, key, scope.route.param, rowIdKey);
}

/**
 * `value` with every `fixture:<key>` string, at any depth, rewritten to the
 * route answering that fixture ({@link dataUrl}), and every `page:<id>` string
 * to the viewer's URL of that page. A key the page lacks is reported and still
 * rewritten, so the block shows the error a missing route gives it.
 */
export function rewriteFixtures(
  value: Json,
  pointer: string,
  scope: FixtureScope,
): Json {
  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      rewriteFixtures(entry, `${pointer}/${index}`, scope),
    );
  }
  const object = jsonObjectSchema.safeParse(value);
  if (object.success) return rewriteObject(object.data, pointer, scope);
  const key = fixtureKeyOf(value);
  if (key !== undefined) return fixtureRoute(scope, key, pointer);
  const target = pageLinkTarget(value);
  return target === undefined ? value : linkTo(scope, target, pointer);
}

/** {@link rewriteFixtures} over the values of an object. */
export function rewriteObject(
  object: JsonObject,
  pointer: string,
  scope: FixtureScope,
): JsonObject {
  return Object.fromEntries(
    Object.entries(object).map(([key, entry]) => [
      key,
      rewriteFixtures(entry, `${pointer}${jsonPointer([key])}`, scope),
    ]),
  );
}

const rowsSchema = z.array(jsonObjectSchema);

/** Whether a fixture is an array of objects: the rows {@link parseRows} copies. */
export function isRows(fixture: Json): fixture is JsonObject[] {
  return Array.isArray(fixture) && fixture.every(isJsonObject);
}

/** The rows of a fixture, or undefined when it is not an array of objects. */
export function parseRows(fixture: Json): JsonObject[] | undefined {
  const parsed = rowsSchema.safeParse(fixture);
  return parsed.success ? parsed.data : undefined;
}
