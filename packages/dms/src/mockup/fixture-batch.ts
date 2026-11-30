import { createHash } from "node:crypto";
import { z } from "zod";
import { fixtureUrl, MOCKUP_API } from "./fixtures";
import {
  isJsonObject,
  type Json,
  type MockupName,
  type MockupNode,
} from "./model";

/**
 * The fixtures one page's compiled tree reads, as one answer: each key is the
 * fixture route the tree names, `/api/mockup/<name>[/tenants/<tenant>]/pages/<page>/fixtures/<key>`
 * without a suffix or a query, and each value is that fixture as the tenant
 * sees it. A fixture the tree names and no page holds has no entry.
 */
export type FixtureBatch = Record<string, Json>;

/** A fixture a tree reads: the page that holds it and its key. */
export interface FixtureRef {
  pageId: string;
  key: string;
}

/** A batch as the route sends it: its JSON text, and the strong ETag over that text. */
export interface FixtureBatchAnswer {
  body: string;
  etag: string;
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
 * Every fixture the compiled `trees` of a page of `name` name, each once, in
 * the order the trees first name them. A string names one when it starts at
 * the mockup's fixture routes, as the compiler writes them and as the viewer
 * moves them under a tenant.
 */
export function fixtureRefsOf(
  name: MockupName,
  trees: ReadonlyArray<readonly MockupNode[]>,
): FixtureRef[] {
  const prefix = `${MOCKUP_API}/${name}/pages/`;
  const found = new Map<string, FixtureRef>();
  const visit = (text: string) => {
    if (!text.startsWith(prefix)) return;
    const match = REF_PATTERN.exec(text.slice(prefix.length));
    if (!match) return;
    const [, pageId, key] = match;
    found.set(`${pageId}/${key}`, { pageId, key });
  };
  for (const tree of trees) {
    for (const node of tree) visitNode(node, visit);
  }
  return [...found.values()];
}

/** The route {@link FixtureBatch} names the fixture `key` of `pageId` by, as `tenant` sees it when one is given. */
export function batchKeyOf(
  name: MockupName,
  pageId: string,
  key: string,
  tenant?: string,
): string {
  return tenant === undefined
    ? fixtureUrl(name, pageId, key)
    : `${MOCKUP_API}/${name}/tenants/${encodeURIComponent(tenant)}/pages/${pageId}/fixtures/${key}`;
}

/** `batch` as the route sends it. */
export function answerOf(batch: FixtureBatch): FixtureBatchAnswer {
  const body = JSON.stringify(batch);
  const digest = createHash("sha256").update(body).digest("base64url");
  return { body, etag: `"${digest}"` };
}

/**
 * Whether an `If-None-Match` header lists `etag`: a comma separated list of
 * entity tags, each compared weakly.
 */
export function etagMatches(
  header: string | string[] | undefined,
  etag: string,
): boolean {
  return (Array.isArray(header) ? header : [header ?? ""])
    .flatMap((value) => value.split(","))
    .some((value) => value.trim().replace(/^W\//, "") === etag);
}
