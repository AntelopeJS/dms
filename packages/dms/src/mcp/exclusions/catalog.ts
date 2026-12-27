import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { metadataOwner } from "@antelopejs/interface-dms/page/internal/metadata-owner";
import { pageMetadataByFullId } from "@antelopejs/interface-dms/page/internal/registry";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import type { StoredAiExclusion } from "../../db";
import { type MemberReader, memberReader } from "../data/as-member";
import { listPages, tablesOf } from "../data/catalog";
import { dataRouteOf } from "../data/exclusions";
import { type DataPage, type DataTable, servedTables } from "../data/layouts";
import { DataRefusal } from "../data/refusal";
import { verifiedSessionClaims } from "../../implementations/dms-auth/services";
import { pageStructureVersion } from "../../implementations/dms/services";
import { receivingOrigin } from "../origin";
import { VisiblePagesCache } from "./visible-pages-cache";

const HTTP_UNAUTHORIZED = 401;
const HTTP_MISDIRECTED = 421;
const PATH_SEPARATOR = "/";

/**
 * The DMS's own pages, left out of the picker: their tables hold the
 * workspace's own settings and the AI module's, not the project's data.
 */
const DMS_PAGE_PATHS = [
  "/settings",
  "/modules/ai",
  "/modules/store",
  "/studio",
];

/** A table the editor offers, named as the page shows it. */
export interface PickableTable {
  id: string;
  /** Its caption, else its page's title; a translation key when it starts with `$`. */
  title: string;
  /** Its place among the page's tables, set when the page shows several. */
  position?: number;
  route: string;
}

/** A page the editor offers, with the tables it shows. */
export interface PickablePage {
  path: string;
  /** A translation key when it starts with `$`. */
  title: string;
  tables: PickableTable[];
}

/** One field of a data route in the editor's checklist. */
export interface ChecklistField {
  field: string;
  /** The column's header, a translation key when it starts with `$`. */
  header: string;
  isExcluded: boolean;
  /** Its code marks it `ai: false`: hidden in every workspace, not editable here. */
  isHiddenInCode: boolean;
  /** A table the user can see lists it: else it is excluded, and stale. */
  isShown: boolean;
}

/** What the editor offers: the pages and tables, and each route's fields. */
export interface AiExclusionCandidates {
  pages: PickablePage[];
  routes: Array<{ route: string; fields: ChecklistField[] }>;
}

/** A page the user can open, with the tables it shows them. */
export interface VisiblePage {
  page: DataPage;
  tables: DataTable[];
}

function isDmsPage(path: string): boolean {
  return DMS_PAGE_PATHS.some(
    (prefix) =>
      path === prefix || path.startsWith(`${prefix}${PATH_SEPARATOR}`),
  );
}

/** The tables of a page an agent may read: hiding a field of a block that none reads changes nothing. */
async function readableTables(
  reader: MemberReader,
  page: DataPage,
): Promise<DataTable[]> {
  const tables = await tablesOf(reader, page);
  return tables.filter(({ block }) => block?.refusal === undefined);
}

/**
 * Reads the DMS's routes as the signed-in user, exactly as the data tools
 * read them as that member, but without the workspace's exclusions: the
 * editor shows what they hide.
 */
function readerOf(ctx: RequestContext, user: User): MemberReader {
  const token = ctx.rawRequest.headers.authorization?.split(" ")[1];
  const sessionId =
    token === undefined ? undefined : verifiedSessionClaims(token)?.sessionId;
  if (sessionId === undefined) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, { error: "unauthorized" });
  }
  const origin = receivingOrigin(ctx.rawRequest);
  if (origin === undefined) {
    throw new HTTPResult(HTTP_MISDIRECTED, { error: "no_tcp_origin" });
  }
  const reader = memberReader({
    user,
    tenantId: getRequestTenantId(ctx),
    binding: { kind: "session", sessionId },
    scope: "read",
    origin,
  });
  return {
    get: (pathAndQuery, schema) => reader.get(pathAndQuery, schema),
    excludedFields: async () => new Map(),
  };
}

const visiblePagesCache = new VisiblePagesCache<VisiblePage[]>({
  now: Date.now,
  structure: pageStructureVersion,
});

async function lookUpVisiblePages(
  ctx: RequestContext,
  user: User,
  layoutUrls?: ReadonlySet<string>,
): Promise<VisiblePage[]> {
  const reader = readerOf(ctx, user);
  const pages = (await listPages(reader)).filter(
    ({ path, layoutUrl }) =>
      !isDmsPage(path) && (layoutUrls?.has(layoutUrl) ?? true),
  );
  const described = await Promise.all(
    pages.map(async (page) => {
      try {
        return { page, tables: await readableTables(reader, page) };
      } catch (error) {
        if (error instanceof DataRefusal) return { page, tables: [] };
        throw error;
      }
    }),
  );
  return described.filter(({ tables }) => tables.length > 0);
}

/**
 * The project's pages the user can open, but the DMS's own, each with the
 * tables it shows them; a page that refuses them is left out. Looking them up
 * reads every page, so the answer is kept a while per member: see
 * {@link VisiblePagesCache}.
 */
export function visiblePages(
  ctx: RequestContext,
  user: User,
): Promise<VisiblePage[]> {
  return visiblePagesCache.get(getRequestTenantId(ctx), user._id, () =>
    lookUpVisiblePages(ctx, user),
  );
}

function layoutUrlsReading(routes: ReadonlySet<string>): Set<string> {
  const layoutUrls = new Set<string>();
  for (const metadata of pageMetadataByFullId.values()) {
    const { layoutRef } = metadataOwner(metadata);
    if (!layoutRef || !metadata.pageInfo) continue;
    const isReading = servedTables(layoutRef).some((table) =>
      routes.has(dataRouteOf(table)),
    );
    if (isReading) layoutUrls.add(metadata.pageInfo.layoutUrl);
  }
  return layoutUrls;
}

export async function visiblePagesReading(
  ctx: RequestContext,
  user: User,
  routes: ReadonlySet<string>,
): Promise<VisiblePage[]> {
  if (routes.size === 0) return [];
  return lookUpVisiblePages(ctx, user, layoutUrlsReading(routes));
}

function pageTitle(page: DataPage): string {
  return page.title ?? page.path;
}

function pickable({ page, tables }: VisiblePage): PickablePage {
  const isSeveral = tables.length > 1;
  return {
    path: page.path,
    title: pageTitle(page),
    tables: tables.map((table, index) => ({
      id: table.id,
      title: table.caption ?? pageTitle(page),
      position:
        isSeveral && table.caption === undefined ? index + 1 : undefined,
      route: dataRouteOf(table),
    })),
  };
}

/** The titles of the tables reading a route, as the pages show them. */
export function tablesReading(pages: VisiblePage[], route: string): string[] {
  const titles = pages.flatMap((visible) =>
    pickable(visible)
      .tables.filter((table) => table.route === route)
      .map((table) => table.title),
  );
  return [...new Set(titles)];
}

/** Every column of every table reading each route, by field, with its header. */
function shownFields(pages: VisiblePage[]) {
  const byRoute = new Map<string, Map<string, ChecklistField>>();
  for (const table of pages.flatMap(({ tables }) => tables)) {
    const route = dataRouteOf(table);
    const fields = byRoute.get(route) ?? new Map<string, ChecklistField>();
    for (const column of table.columns) {
      const known = fields.get(column.field);
      fields.set(column.field, {
        field: column.field,
        header: known?.header ?? column.header ?? column.field,
        isExcluded: false,
        isHiddenInCode:
          (known?.isHiddenInCode ?? false) || column.redacted === true,
        isShown: true,
      });
    }
    byRoute.set(route, fields);
  }
  return byRoute;
}

/** The header each field of a route shows, by field. */
export function fieldHeaders(
  pages: VisiblePage[],
): Map<string, Map<string, string>> {
  const headers = new Map<string, Map<string, string>>();
  for (const [route, fields] of shownFields(pages)) {
    headers.set(
      route,
      new Map([...fields].map(([field, { header }]) => [field, header])),
    );
  }
  return headers;
}

/**
 * Every route the user can see or the workspace has a row for, with the
 * fields of every table reading it and which of them are excluded, a stale
 * one included.
 */
export function candidatesOf(
  pages: VisiblePage[],
  entries: StoredAiExclusion[],
): AiExclusionCandidates {
  const shown = shownFields(pages);
  const excluded = new Map(entries.map((e) => [e.route, new Set(e.fields)]));
  const routes = new Set([...shown.keys(), ...excluded.keys()]);
  return {
    pages: pages.map(pickable),
    routes: [...routes].map((route) => {
      const fields = shown.get(route) ?? new Map<string, ChecklistField>();
      const hidden = excluded.get(route) ?? new Set<string>();
      const listed = [...fields.values()].map((field) => ({
        ...field,
        isExcluded: hidden.has(field.field),
      }));
      for (const field of hidden) {
        if (fields.has(field)) continue;
        listed.push({
          field,
          header: field,
          isExcluded: true,
          isHiddenInCode: false,
          isShown: false,
        });
      }
      return { route, fields: listed };
    }),
  };
}
