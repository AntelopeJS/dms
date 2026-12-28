import {
  getTableViewMetaFor,
  storedRowIdKey,
} from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  type Parameters,
  Query,
  Validation,
} from "@antelopejs/interface-data-api/components";
import type {
  DataAPIMeta,
  StoredRow,
} from "@antelopejs/interface-data-api/metadata";
import {
  type Stream,
  ValueProxy,
  type ValueProxyOrValue,
} from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { getMetadata } from "@antelopejs/interface-database-decorators/common";
import { ModifiersStaticMetadata } from "@antelopejs/interface-database-decorators/modifiers/common";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import { HasAnyPermission } from "@antelopejs/interface-dms/permissions";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { SearchableMeta } from "@antelopejs/interface-dms/base";
import { ownValue } from "../../utils/own-value";
import { resolveFilterTokens } from "./filter-tokens";
import {
  listGroupedPage,
  type PageWindow,
  readGroupOrder,
} from "./group-order";
import {
  isBoolean,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";

const HTTP_BAD_REQUEST = 400;
/**
 * The shortest search the list route applies: it reads a shorter one as no
 * search at all and answers every row.
 */
export const MIN_SEARCH_LENGTH = 2;
const IDS_KEY = "ids";
const ID_KEY_KEY = "idKey";

type SearchCountResult = { total: number };

/** The controller the search runs against; the same for every field. */
interface SearchTarget {
  searchValue: string;
  context: RequestContext;
  meta: DataAPIMeta;
  thisObj: DataControllerInstance;
}

type Condition = ValueProxyOrValue<boolean>;

type SearchFilter = NonNullable<DataAPIMeta["filters"][string]>;

/**
 * The filter matching a searchable field: the data-api filter a `filterable`
 * column (or `@Filter`) declared, else the filter of the field's column type.
 * Search is distinct from filtering, so a field need not be filterable to be
 * searched.
 */
function resolveSearchFilter(
  field: string,
  target: SearchTarget,
): SearchFilter | undefined {
  const declared = ownValue(target.meta.filters, field);
  if (declared) {
    return declared;
  }
  const columnType = ownValue(
    getTableViewMetaFor(target.thisObj).columns,
    field,
  )?.type;
  return columnType?.filter.bind(columnType);
}

function applySearchFilter(
  row: ValueProxy<StoredRow>,
  field: string,
  compareMode: string,
  target: SearchTarget,
): Condition {
  const { searchValue, context, meta, thisObj } = target;
  const filterFunc = resolveSearchFilter(field, target);

  if (!filterFunc) {
    return false;
  }

  const contextWithThis = Object.assign({}, context, { this: thisObj });
  const unlockedValue = Validation.UnlockRequest<StoredRow, string>(
    thisObj,
    meta,
    row,
    field,
  );
  return filterFunc(
    contextWithThis,
    unlockedValue,
    field,
    searchValue,
    compareMode,
    row,
  );
}

function either(a: Condition, b: Condition): Condition {
  if (isBoolean(a)) return a ? true : b;
  if (isBoolean(b)) return b ? true : a;
  return a.or(b);
}

function applyGlobalSearch(
  query: Stream<StoredRow>,
  searchableFields: Record<string, string>,
  target: SearchTarget,
): Stream<StoredRow> {
  const fieldEntries = Object.entries(searchableFields);

  if (fieldEntries.length === 0) {
    return query;
  }

  return query.filter((row: ValueProxy<StoredRow>) =>
    fieldEntries
      .map(([field, mode]) => applySearchFilter(row, field, mode, target))
      .reduce(either, false),
  );
}

function extractSearchParameter(reqCtx: RequestContext): string | undefined {
  if (reqCtx.url.searchParams.has("search")) {
    const searchValue = reqCtx.url.searchParams.get("search");
    if (!searchValue) {
      return undefined;
    }
    if (searchValue.length >= MIN_SEARCH_LENGTH) {
      return searchValue;
    }
  }
  return undefined;
}

async function computeEffectivePermissions(
  reqCtx: RequestContext,
  user: User | undefined,
  permissions: Set<string> | undefined,
): Promise<Set<string> | undefined> {
  if (permissions) {
    return permissions;
  }
  if (!user) {
    return undefined;
  }
  const tenantId = getRequestTenantId(reqCtx);
  return loadMemberPermissions(user, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
}

async function canViewArchived(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  user: User | undefined,
  permissions: Set<string> | undefined,
): Promise<boolean> {
  const tableViewMeta = getTableViewMetaFor(thisObj);

  const permissionIds = tableViewMeta.actionPermissionIds("viewArchived");
  if (permissionIds.length === 0) {
    return true;
  }
  const resolved = await computeEffectivePermissions(reqCtx, user, permissions);
  if (!resolved) {
    return false;
  }
  return HasAnyPermission(resolved, permissionIds);
}

/**
 * The filter tuple listing archived rows, or active ones. A row whose archive
 * field was never written (created before archive mode, or by a form that
 * leaves the field out) is active: it is matched as "not archived" rather
 * than "archived is false", which a missing field never equals.
 * @internal
 */
export function archiveFilter(
  archived: boolean,
): NonNullable<Parameters.ListParameters["filters"]>[string] {
  return ["true", archived ? "eq" : "ne"];
}

export async function applyArchiveFilter(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  user: User | undefined,
  permissions: Set<string> | undefined,
  filters: Parameters.ListParameters["filters"],
): Promise<Parameters.ListParameters["filters"]> {
  const tableViewMeta = getTableViewMetaFor(thisObj);
  const archiveField = tableViewMeta?.archiveField;
  if (!archiveField) {
    return filters;
  }

  const showArchived = reqCtx.url.searchParams.get("showArchived");
  const hasViewArchived = await canViewArchived(
    thisObj,
    reqCtx,
    user,
    permissions,
  );

  if (!hasViewArchived) {
    assert(
      showArchived !== "true",
      403,
      "$dms.refusals.archive.cannot_view_archived",
    );
    return { ...filters, [archiveField]: archiveFilter(false) };
  }

  if (!isString(showArchived)) {
    return filters;
  }

  return {
    ...filters,
    [archiveField]: archiveFilter(showArchived === "true"),
  };
}

/**
 * The stored column `ids` names rows by: `idKey` when the request names one
 * the listed rows carry — what a relation picker stores, its
 * `keyMapping.value` — else the column the table's row id key is stored in.
 */
function resolveIdsField(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  pluck: Set<string> | undefined,
): string {
  const requested = reqCtx.url.searchParams.get(ID_KEY_KEY);
  if (requested && pluck?.has(requested)) return requested;
  return storedRowIdKey(thisObj);
}

/**
 * The rows a list answers narrowed to the `ids` the request names
 * (`?ids=a&ids=b`), so a relation field can label the ids it holds without
 * paging through every row. The filters, search, archive view and row rules
 * still apply: it only narrows what the caller may already read.
 */
function applyIdsRestriction(
  query: Stream<StoredRow>,
  ids: string[],
  field: string,
): Stream<StoredRow> {
  const named = ValueProxy.constant<unknown[]>(ids);
  return query.filter((row: ValueProxy<StoredRow>) =>
    named.includes(row.key(field)),
  );
}

/** What a list request reads, its filters resolved, the archive view the user may see included. */
export interface ListScope {
  thisObj: DataControllerInstance;
  reqCtx: RequestContext;
  params: Parameters.ListParameters;
  meta: DataAPIMeta;
  model: ReturnType<typeof Query.GetModel>;
  filters: Parameters.ListParameters["filters"];
}

/** The scope of a list request: the controller's model and the filters it resolves, archive view included. */
export async function resolveListScope(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  params: Parameters.ListParameters,
  user?: User,
  permissions?: Set<string>,
): Promise<ListScope> {
  const meta = GetDataControllerMeta(thisObj);
  const model = Query.GetModel(thisObj, meta);

  const filters = await applyArchiveFilter(
    thisObj,
    reqCtx,
    user,
    permissions,
    resolveFilterTokens(params?.filters, {
      userId: user?._id,
      now: new Date(),
    }),
  );
  return { thisObj, reqCtx, params, meta, model, filters };
}

/** The unrun queries of a list request: the rows its filters, `named` ids and search select, their count, and the joins left to its pages. */
export function buildFilteredQuery(
  {
    thisObj,
    reqCtx,
    params,
    meta,
    model,
    filters: filtersWithArchive,
  }: ListScope,
  named?: { ids: string[]; field: string },
) {
  const sort: globalThis.Parameters<typeof Query.List>[4] = params?.sortKey
    ? [params.sortKey, params.sortDirection]
    : undefined;

  let [query, queryTotal, deferredJoined] = Query.List(
    thisObj,
    meta,
    model.table,
    reqCtx,
    sort,
    filtersWithArchive,
    model.database,
    {
      exposeDeferredJoined:
        named !== undefined && !ownValue(meta.fields, named.field)?.joined,
    },
  );

  if (named) {
    query = applyIdsRestriction(query, named.ids, named.field);
    queryTotal = query.count();
    query = Query.Joined(
      model.database,
      meta,
      query,
      deferredJoined,
    ).cast<StoredRow>();
    deferredJoined = new Set();
  }

  const searchValue = extractSearchParameter(reqCtx);

  if (searchValue) {
    const searchableMeta = GetMetadata(meta.target, SearchableMeta);
    const searchableFields = searchableMeta?.getSearchableFields() || {};

    if (Object.keys(searchableFields).length > 0) {
      query = applyGlobalSearch(query, searchableFields, {
        searchValue,
        context: reqCtx,
        meta,
        thisObj,
      });
      queryTotal = query.count();
    }
  }

  return {
    meta,
    model,
    query,
    queryTotal,
    deferredJoined,
    filters: filtersWithArchive,
  };
}

export async function countWithSearch(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  params: Parameters.ListParameters,
  user?: User,
  permissions?: Set<string>,
): Promise<SearchCountResult> {
  const { queryTotal } = buildFilteredQuery(
    await resolveListScope(thisObj, reqCtx, params, user, permissions),
  );
  const total = await queryTotal.run();
  return { total };
}

/**
 * The getters a list mode does not list, and the localized, encrypted and
 * hashed fields it does not list either: a row keeps those fields together, so
 * reading one brings them all.
 */
function unlistedFields(meta: DataAPIMeta, pluckMode: string): Set<string> {
  const { props, getters } = meta.readable._default;
  const { fields: modified } = getMetadata(
    meta.tableClass,
    ModifiersStaticMetadata,
  );
  const stored = props.filter(
    ([key, field]) =>
      ownValue(modified, field.dbName || key) !== undefined &&
      !ownValue(field.listable ?? {}, pluckMode)?.length,
  );
  const computed = getters.filter(
    ([, field]) => !ownValue(field.listable ?? {}, pluckMode),
  );
  return new Set([...stored, ...computed].map(([key]) => key));
}

export async function listWithSearch(
  thisObj: DataControllerInstance,
  reqCtx: RequestContext,
  params: Parameters.ListParameters,
  user?: User,
  permissions?: Set<string>,
): Promise<{
  results: StoredRow[];
  total: number;
  offset: number;
  limit: number;
}> {
  const scope = await resolveListScope(
    thisObj,
    reqCtx,
    params,
    user,
    permissions,
  );
  const pluckMode = params.pluckMode ?? "list";
  const pluck: Set<string> | undefined = scope.meta.pluck[pluckMode];
  const ids = reqCtx.url.searchParams.getAll(IDS_KEY);
  const { meta, model, query, queryTotal, deferredJoined, filters } =
    buildFilteredQuery(
      scope,
      ids.length > 0
        ? { ids, field: resolveIdsField(thisObj, reqCtx, pluck) }
        : undefined,
    );

  if (!(params.noPluck || pluck)) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.table.no_pluck_fields",
      params: { pluckMode },
    });
  }

  const offset = params.offset || 0;
  const limit = params.limit || 10;
  const readPage = (selection: Stream<StoredRow>, page: PageWindow) =>
    Query.ListPage(model.database, meta, selection, {
      ...page,
      filters,
      sortKey: params.sortKey,
      pluck: params.noPluck ? undefined : pluck,
      noForeign: params.noForeign,
      deferredJoined,
    }).run();

  const groupOrder = readGroupOrder(
    reqCtx,
    params,
    meta,
    params.noPluck ? undefined : pluck,
  );
  const [dbResult, dbTotal] = await Promise.all([
    groupOrder
      ? listGroupedPage(query, groupOrder, { offset, limit }, readPage)
      : readPage(query, { offset, limit }),
    queryTotal.run(),
  ]);

  const unlisted = params.noPluck
    ? new Set<string>()
    : unlistedFields(meta, pluckMode);
  const results = await Promise.all(
    dbResult.map(async (entry) => {
      const entryInstance = model.constructor.fromDatabase(entry);
      assert(entryInstance, 500, "The database answered an empty row.");
      Validation.Unlock(thisObj, meta, entryInstance);
      const row = await Query.ReadProperties(thisObj, meta, entryInstance);
      return Object.fromEntries(
        Object.entries(row).filter(([key]) => !unlisted.has(key)),
      );
    }),
  );

  Validation.ClearInternal(meta, results);

  return {
    results,
    total: dbTotal,
    offset,
    limit,
  };
}
