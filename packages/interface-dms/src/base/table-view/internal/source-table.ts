import type {
  ComponentBuilder,
  ComponentFilter,
  ComponentMetadata,
} from "../../../component";
import { ReadonlyBehaviorType } from "../../types";
import { serializeType } from "../../data-types";
import { LIST_ACTION } from "./auth";
import { serializeColumnDisplay } from "./column-display";
import {
  serializeCustomButtons,
  serializeExpandable,
  serializeRowActions,
  serializeTableViewDisplays,
} from "./factory-helpers";
import { registerTableViewCustomTopics } from "./realtime";
import { serializeEmptyStates } from "./footer";
import {
  serveTableViewEmbeds,
  tableViewEmbeddedBlocks,
} from "./embedded-blocks";
import { declareEmbeddedBlocks } from "../../../page/internal/embedded-blocks";
import {
  resolveCustomButtons,
  resolveCustomRowActions,
} from "./request-filter";
import { resolveTableViewTabs, serializeTableViewTabs } from "./tabs";
import {
  assertTabTargets,
  validateDefaultDisplay,
  validateDisplayIds,
  validatePageSize,
  warnIfQuickFiltersLackValues,
} from "./validation";
import type {
  TableViewSourceCapabilities,
  TableViewSourceColumn,
  TableViewSourceOptions,
  TableViewSourceSerialized,
} from "../source";
import type { TableViewOptionsSerialized } from "../options";

const NO_BUILT_IN_ACTIONS = {
  add: false,
  edit: false,
  delete: false,
  duplicate: false,
  details: false,
  copyLink: false,
  archive: false,
  restore: false,
} as const;

const byOrder = (
  [, a]: [string, TableViewSourceColumn],
  [, b]: [string, TableViewSourceColumn],
) => (a.order ?? 0) - (b.order ?? 0);

/**
 * Whether the table offers a search or a sort: the route handles it, or it
 * answers every row and the browser does.
 */
function browserCan(
  capabilities: TableViewSourceCapabilities,
  capability: "search" | "sort",
): boolean {
  return !!capabilities[capability] || !capabilities.paginate;
}

/** The columns as the column metadata of a table view carries them. */
function serializeSourceColumns<Column extends TableViewSourceColumn>(
  columns: Record<string, Column>,
  capabilities: TableViewSourceCapabilities,
  extraFields: (column: Column) => object,
) {
  return Object.entries(columns)
    .sort(byOrder)
    .map(([key, column]) => ({
      id: key,
      header: column.name ?? key,
      isVisible: column.isVisible,
      type: serializeType(column.type),
      accessorKey: key,
      listable: true,
      enableSorting: !!column.sortable && browserCan(capabilities, "sort"),
      enableColumnFilter: !!column.filterable && !!capabilities.filter,
      cellWrap: column.cellWrap,
      size: column.size,
      display: serializeColumnDisplay(column.display),
      readonlyBehavior: ReadonlyBehaviorType.default,
      ...(column.ai === false && { ai: false }),
      ...extraFields(column),
    }));
}

/** Where `fetchRowUrl` takes the row's id. */
const ROW_ID_TOKEN = "{{row.id}}";
const ROW_ID_PATTERN = /\{\{\s*row\.id\s*\}\}/;

/**
 * Tabs, quick filters and `queryParamFilters` send column filters
 * (`filter_<field>`), which only a route reading them can apply.
 */
function assertSourceFilters(
  where: string,
  options: SourceTableOptions<TableViewSourceColumn>,
): void {
  const filtering =
    (options.tabs?.some((tab) => tab.filter) ?? false) ||
    (options.quickFilters?.length ?? 0) > 0;
  if (filtering && !options.capabilities?.filter) {
    throw new Error(
      `${where} filters with tabs or quick filters, which needs capabilities.filter: the route applies the filters`,
    );
  }
  const hasQueryParamFilters =
    Object.keys(options.queryParamFilters ?? {}).length > 0;
  if (hasQueryParamFilters && !options.capabilities?.filter) {
    throw new Error(
      `${where} sets queryParamFilters, which needs capabilities.filter: the route applies the filters`,
    );
  }
}

/**
 * The checks `TableView()` runs that apply to a source — the page size,
 * the display ids, a tab filtering or linking — and its own: tabs, quick
 * filters and `queryParamFilters` send column filters, which only a route
 * reading them can apply,
 * and every key an option names (card fields included) must be a column. A
 * quick filter on a column with no values to pick is warned about.
 */
function assertSourceOptions(
  where: string,
  options: SourceTableOptions<TableViewSourceColumn>,
): void {
  validatePageSize(where, options.pageSize);
  validateDisplayIds(where, options.displays);
  validateDefaultDisplay(where, options);
  assertTabTargets(where, options.tabs);
  if (options.fetchRowUrl && !ROW_ID_PATTERN.test(options.fetchRowUrl)) {
    throw new Error(
      `${where} sets fetchRowUrl without ${ROW_ID_TOKEN}: the route needs the row's id`,
    );
  }
  assertSourceFilters(where, options);
  const keys = [
    ...(options.tabs ?? []).flatMap((tab) =>
      tab.filter ? [tab.filter.accessorKey] : [],
    ),
    ...(options.quickFilters ?? []).map((filter) => filter.field),
    ...(options.labelKey ? [options.labelKey] : []),
    ...(options.card?.fields ?? []),
  ];
  for (const key of keys) {
    const column = Object.hasOwn(options.columns, key)
      ? options.columns[key]
      : undefined;
    if (!column) {
      throw new Error(`${where} references unknown column "${key}"`);
    }
  }
  warnIfQuickFiltersLackValues(where, options.columns, options.quickFilters);
}

/**
 * The options of a table over a module's own route, whatever the column type:
 * `TableViewSourceOptions` with its columns of type `Column`.
 *
 * @internal
 */
export type SourceTableOptions<Column extends TableViewSourceColumn> = Omit<
  TableViewSourceOptions,
  "columns"
> & { columns: Record<string, Column> };

/**
 * What a block built over the source table adds to it.
 *
 * @internal
 */
export interface SourceTableSpec<
  Column extends TableViewSourceColumn,
  Served extends TableViewOptionsSerialized,
> {
  /** How registration errors name the table: `TableView.fromSource(/api/x)`. */
  where: string;
  /** The component's name and icon in the page editor. */
  meta: Partial<ComponentMetadata>;
  /** The fields each served column carries besides a source column's. */
  columnFields?: (column: Column) => object;
  /** The options as served, from the ones a source table serves. */
  served: (source: TableViewOptionsSerialized) => Served;
  /** Runs on the options the source table's own filter step resolved. */
  filter?: ComponentFilter<Served>;
}

/**
 * The options a source table serves, before any request narrows them: its
 * columns, its source, its toolbar and its row actions.
 */
function serveSourceTable<Column extends TableViewSourceColumn>(
  where: string,
  options: SourceTableOptions<Column>,
  columnFields: (column: Column) => object,
): TableViewOptionsSerialized {
  const capabilities = options.capabilities ?? {};
  if (options.expandable?.lazyLoad) {
    throw new Error(
      `TableView expandable on ${where} sets lazyLoad: a source has no get route to load a row from`,
    );
  }
  const source: TableViewSourceSerialized = {
    fetchUrl: options.fetchUrl,
    capabilities,
  };
  if (options.fetchRowUrl) source.fetchRowUrl = options.fetchRowUrl;
  if (options.periodScope) source.periodScope = options.periodScope;
  const config = {
    location: options.fetchUrl,
    columns: serializeSourceColumns(
      options.columns,
      capabilities,
      columnFields,
    ),
  };
  return {
    ...config,
    source,
    rowActions: serializeRowActions({
      ...options.rowActions,
      ...NO_BUILT_IN_ACTIONS,
    }),
    rowIdKey: options.rowIdKey,
    labelKey: options.labelKey,
    caption: options.caption,
    layout: options.layout,
    density: options.density,
    maxHeight: options.maxHeight,
    rowClick: options.rowClick,
    pageSize: options.pageSize,
    pagination: options.pagination,
    footer: options.footer,
    expandable: serializeExpandable(
      where,
      { columns: options.columns },
      options.expandable,
    ),
    emptyStates: serializeEmptyStates(options.emptyStates),
    searchable: browserCan(capabilities, "search"),
    searchPlaceholder: options.searchPlaceholder,
    searchShortcut: options.searchShortcut,
    quickFilters: options.quickFilters,
    queryParamFilters: options.queryParamFilters,
    tabs: serializeTableViewTabs(options.tabs),
    displays: serializeTableViewDisplays(options),
    defaultDisplay: options.defaultDisplay,
    mobileDisplay: options.mobileDisplay,
    defaultSort: options.defaultSort,
    pinnedRows: options.pinnedRows,
    customButtons: serializeCustomButtons(options.customButtons),
    enableTableExport: false,
    enableTableImport: false,
    realtime: false,
    realtimeTopic: options.realtimeTopic,
    liveHold: options.liveHold,
    formComponents: {},
  };
}

/**
 * Configures `builder` as a table over the rows a module's own route lists:
 * the list action, the columns, the source, custom row actions and buttons
 * resolved per permission. `TableView.fromSource` and the blocks built over
 * it share this.
 *
 * @internal
 */
export function configureSourceTable<
  Column extends TableViewSourceColumn,
  Served extends TableViewOptionsSerialized,
  Builder extends ComponentBuilder<Served>,
>(
  builder: Builder,
  options: SourceTableOptions<Column>,
  spec: SourceTableSpec<Column, Served>,
): Builder {
  assertSourceOptions(spec.where, options);
  const declaredCustomButtons = options.customButtons;
  const declaredCustomRowActions = options.rowActions?.custom;
  const declaredTabs = options.tabs;
  builder.action(LIST_ACTION, {
    title: "$dms.table.action_list",
    icon: "i-ph-list",
  });
  for (const { id, permission, permissionId } of declaredCustomButtons ?? []) {
    if (id) builder.button(id, { permission, permissionId });
  }
  declareEmbeddedBlocks(builder, tableViewEmbeddedBlocks(options));
  const sourceServed = serveSourceTable(
    spec.where,
    options,
    spec.columnFields ?? (() => ({})),
  );
  return builder
    .options(spec.served(sourceServed))
    .meta(spec.meta)
    .blockCreated((parentPage) => {
      const parentInfo = parentPage.pageInfo;
      if (!parentInfo) return;
      registerTableViewCustomTopics(parentInfo.fullId, options.realtimeTopic);
    })
    .blockFilter(async (permissions, served, permissionId, context) => {
      const embedded = await serveTableViewEmbeds(
        options,
        served,
        permissions,
        permissionId,
        context,
      );
      const resolved = {
        ...embedded,
        rowActions: {
          ...embedded.rowActions,
          custom: await resolveCustomRowActions(
            permissions,
            declaredCustomRowActions,
            embedded.rowActions?.custom,
            permissionId,
            context,
          ),
        },
        customButtons: await resolveCustomButtons(
          permissions,
          declaredCustomButtons,
          embedded.customButtons,
          permissionId,
          context,
        ),
        tabs: await resolveTableViewTabs(
          permissions,
          declaredTabs,
          embedded.tabs,
          permissionId,
        ),
      };
      return spec.filter
        ? spec.filter(permissions, resolved, permissionId, context)
        : resolved;
    });
}
