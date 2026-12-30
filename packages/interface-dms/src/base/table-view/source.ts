import { ComponentBuilder } from "../../component";
import type { ColumnOptions } from "./meta";
import {
  TABLE_VIEW_COMPONENT_NAME,
  UNTITLED_TABLE_VIEW_NAME,
} from "../../component-options/internal/page-layout";
import type {
  TableViewFooterOptions,
  TableViewOptions,
  TableViewOptionsSerialized,
  TableViewRowActionOptions,
} from "./options";
import { configureSourceTable } from "./internal/source-table";

/** A column of a source table: a `@Column`'s options, keyed by row field. */
export interface TableViewSourceColumn extends Pick<
  ColumnOptions,
  | "name"
  | "description"
  | "type"
  | "order"
  | "isVisible"
  | "filterable"
  | "cellWrap"
  | "size"
  | "display"
  | "ai"
> {
  /** The rows can be sorted on it (by the route, or by the browser). */
  sortable?: boolean;
}

/**
 * What the route does with the list query it is sent. What it leaves to the
 * browser, the browser does over the rows the route answered.
 */
export interface TableViewSourceCapabilities {
  /** The route reads `search` and narrows its rows. */
  search?: boolean;
  /** The route reads `sortKey` and `sortDirection`. */
  sort?: boolean;
  /**
   * The route reads `offset` and `limit` and answers one page. The browser
   * can then neither search nor sort rows it never received: the table
   * searches and sorts only if the route does (`search`, `sort`).
   */
  paginate?: boolean;
  /**
   * The route reads `filter_<column>=<mode>:<value>`: columns may then be
   * `filterable`, and tabs and quick filters filter on them.
   */
  filter?: boolean;
}

/**
 * The source table's options, the ones a read-only list can honour, plus
 * `periodScope`: the rows of a report follow a `PeriodSelector` like a chart.
 *
 * Registration refuses a filter tab, `quickFilters` or `queryParamFilters`
 * without `capabilities.filter`, and `expandable.lazyLoad`. It also refuses a
 * name `columns` does not have in `labelKey`, `card.fields`, `expandable`,
 * `quickFilters` or a filter tab.
 */
export interface TableViewSourceOptions extends Pick<
  TableViewOptions,
  | "caption"
  | "layout"
  | "density"
  | "maxHeight"
  | "rowClick"
  | "pageSize"
  | "pagination"
  | "emptyStates"
  | "searchPlaceholder"
  | "searchShortcut"
  | "labelKey"
  | "customButtons"
  | "displays"
  | "defaultDisplay"
  | "mobileDisplay"
  | "card"
  | "expandable"
  | "tabs"
  | "quickFilters"
  | "defaultSort"
  | "pinnedRows"
  | "realtimeTopic"
  | "liveHold"
  | "queryParamFilters"
> {
  /** The columns, keyed by row field, in their declared `order`. */
  columns: Record<string, TableViewSourceColumn>;
  /**
   * Route answering `{ results, total }` for the list query (`offset`,
   * `limit`, `sortKey`, `sortDirection`, `search`, `filter_<column>`).
   *
   * It may name the page it is shown on: `{{params.X}}` is filled with the
   * route parameter `X` of the page URL (`{{params.id}}` on a detail page
   * whose slug is `:id`; `{{params.id:1}}` for the first of a repeated name),
   * `{{query.X}}` with its query parameter `X`, both percent-encoded. The
   * table and its tab counters list again when they change, and request
   * nothing while a token has no value: the table shows its empty state
   * instead.
   */
  fetchUrl: string;
  /**
   * Route answering ONE row, by id: a template where `{{row.id}}` is the
   * row's id (percent-encoded), with the same `{{params.X}}` / `{{query.X}}`
   * tokens as `fetchUrl`, e.g. `"/api/requests/{{row.id}}"`. The route answers the row
   * itself, or an error (a 404) when it is gone.
   *
   * A deep link (`?record=<id>`) to a row the table does not list — an older
   * request beyond the first page — opens through it. The table then looks for
   * the row in its list, 200 rows at a time and up to 5,000: the side panel or
   * drawer shows no position when the list does not hold it. Without it, a deep
   * link opens only a listed row.
   *
   * It is sent no query: one row by id depends on no period, filter, search
   * or page, so a `PeriodSelector` scoping the table does not reach it.
   * Registration refuses a URL without `{{row.id}}`.
   * @example "/api/requests/{{row.id}}"
   */
  fetchRowUrl?: string;
  /** The key of the row id, `_id` by default. */
  rowIdKey?: string;
  /**
   * Id of the `PeriodSelector` the rows follow, as a chart's `periodScope`:
   * `fetchUrl` is requested with `from`, `to`, `preset` and `comparison`
   * (and `compareFrom` / `compareTo` while a comparison is on), and the table
   * and its tab counters list again when the period changes. Nothing is
   * requested until that selector is on the page: the table keeps its
   * skeleton meanwhile.
   */
  periodScope?: string;
  /** What the route handles itself; the browser does the rest. */
  capabilities?: TableViewSourceCapabilities;
  /**
   * Custom actions only: there are no built-in forms over a source.
   * `hasSelection` draws no checkbox, for want of a built-in bulk action.
   */
  rowActions?: Pick<
    TableViewRowActionOptions,
    "custom" | "hasSelection" | "menuLabel"
  >;
  /** The footer's texts and legend; summaries need a data controller. */
  footer?: Pick<TableViewFooterOptions, "countLabel" | "hint" | "legend">;
}

/** Where a source table reads its rows, as it reaches the client. */
export interface TableViewSourceSerialized {
  /**
   * Route answering `{ results, total }`, its `{{params.X}}` and `{{query.X}}`
   * tokens still to fill from the page URL.
   */
  fetchUrl: string;
  /**
   * Route answering one row, `{{row.id}}` its id (see
   * `TableViewSourceOptions`).
   */
  fetchRowUrl?: string;
  /** What the route handles itself; the browser does the rest. */
  capabilities: TableViewSourceCapabilities;
  /** Id of the `PeriodSelector` whose period is sent to `fetchUrl`. */
  periodScope?: string;
}

/**
 * A read-only table view over the rows a module's own route lists, with no
 * data controller behind it: an API's logs, a database's query result, a
 * marketing report. The route answers `{ results, total }` for the list
 * query; what it does not handle itself (`capabilities`) — search, sort,
 * pages — the browser does over the rows it answered. Rows open custom
 * actions (a drawer, a route), never the built-in forms; there is no
 * export nor footer summary, and no realtime beyond its `realtimeTopic`.
 * A `periodScope` sends the period of a `PeriodSelector` with each request.
 */
export function tableViewFromSource(
  options: TableViewSourceOptions,
): ComponentBuilder<TableViewOptionsSerialized> {
  return configureSourceTable(
    new ComponentBuilder<TableViewOptionsSerialized>(TABLE_VIEW_COMPONENT_NAME),
    options,
    {
      where: `TableView.fromSource(${options.fetchUrl})`,
      meta: {
        name: options.caption || UNTITLED_TABLE_VIEW_NAME,
        icon: "i-ph-table",
      },
      served: (source) => source,
    },
  );
}
