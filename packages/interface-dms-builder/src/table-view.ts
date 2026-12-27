import { InterfaceFunction } from "@antelopejs/interface-core";
import type { BlockPath, PageRef } from "./addressing";
import type { MutationOpts, OpResult } from "./results";

/** The displays a table page can offer: the grid, a board, a card per row, rows under group headers. */
export type TableDisplayId = "table" | "kanban" | "cards" | "grouped";

/**
 * A board of cards, one column per value of a single-choice column: a select that is not
 * multiple, a boolean or a status.
 */
export interface KanbanSetting {
  /** A single-choice column of the table. */
  groupBy: string;
  /** Cards move between columns by drag and drop. Default true. */
  draggable?: boolean;
}

/**
 * The order of the groups of a grouped display: `"items"` follows the items of a single select
 * column, a list names the values in order.
 */
export type GroupOrderSetting = "items" | (string | number | boolean)[];

/** The grid with a header row per group of rows. */
export interface GroupedSetting {
  /**
   * A column of the table, marked sortable when it is not. `day` and `week`
   * need a date column.
   */
  groupBy: string;
  /**
   * What the rows of a group share: the same value, day or week. Left out, the
   * page keeps its own while the grouped column stays, else `value`.
   */
  by?: "value" | "day" | "week";
  /**
   * The order of the groups, with `by: "value"` only. `"items"` follows the items of a single
   * select column; a list names 1 to 50 values once each. Rows holding another value, or none,
   * follow. `null` removes the order. Left out, the page keeps its order while the grouped column
   * stays and the rows group by value.
   */
  order?: GroupOrderSetting | null;
  /** A click on a group header folds its rows. */
  collapsible?: boolean;
  /**
   * Group headers show how many rows they hold. `groupBy` is marked filterable
   * when it is not.
   */
  count?: boolean;
}

/** A card per row: its title, then these columns. */
export interface CardsSetting {
  /** Listable columns of the table shown under the card's title; the first few when left out. */
  fields?: string[];
}

/** How a view compares a column with its value. */
export type ViewFilterMode =
  | "is"
  | "is_not"
  | "include"
  | "exclude"
  | "contains"
  | "not_contains"
  | "greater_than"
  | "less_than"
  | "greater_than_or_equal_to"
  | "less_than_or_equal_to"
  | "is_empty"
  | "is_not_empty";

/** One filter of a view. A value may hold the tokens `{{user.id}}`, `{{now}}` and `{{now-7d}}`. */
export interface ViewFilterSetting {
  /** A column of the table, marked filterable when it is not. */
  column: string;
  /** Default `is`. */
  mode?: ViewFilterMode;
  /** A list is joined with commas. Not needed for `is_empty` and `is_not_empty`. */
  value?: string | string[];
}

/** A named state of the table: the rows and the way they are drawn. */
export interface ViewSetting {
  /** Stable, lower-case, used in the URL: `late-orders`. */
  id: string;
  /** The view's name in the switcher; refused when blank. */
  label: string;
  icon?: string;
  /** Shows how many rows the view lists. */
  count?: boolean;
  filters?: ViewFilterSetting[];
  /** The text the view puts in the table's search field. */
  search?: string;
  /**
   * The rows are sorted on the first entry. A column that is not sortable is
   * marked so.
   */
  sort?: { column: string; desc?: boolean }[];
  /** Columns that `order` leaves out follow the ones it lists. */
  columns?: { visible?: string[]; hidden?: string[]; order?: string[] };
  /** One of the displays the table offers. */
  display?: TableDisplayId;
  /** `compact` draws rows 36 px high. */
  density?: "default" | "compact";
}

/** The named views of a table. */
export interface ViewsSetting {
  /** Replaces the views the page has. Two views cannot share an `id`. */
  items: ViewSetting[];
  /** Where the views are drawn. Default `tabs`. */
  layout?: "tabs" | "strip" | "menu";
  /** The id of the view opened on arrival. */
  defaultView?: string;
  /** Users may save the current state as a view of their own. */
  userViews?: boolean;
}

/** A figure of the footer band, computed over every row the table's filters list. */
export interface FooterSummarySetting {
  /** Shown before the figure: `Total`. */
  label: string;
  /** `sum` adds up a number or price column; `count` counts the rows. */
  op: "sum" | "count";
  /** The column summed. Required by `sum`. */
  field?: string;
  /** Only the rows where `column` compares to `value` are summed or counted. */
  where?: {
    column: string;
    op: "equals" | "notEquals" | "in" | "notIn";
    value: string | number | boolean | (string | number | boolean)[];
  };
}

/** The footer band of a table. */
export interface FooterSetting {
  /** Replaces the footer's figures. An empty list removes them. */
  summary?: FooterSummarySetting[];
}

/**
 * What to set on a table page. A key left out is left as the page has it; `null` removes it.
 * Column names are the controller's, as `GetResourceStructure` lists them.
 */
export interface TableViewSettings {
  /** Offers the board. An option the page has and this leaves out stays. */
  kanban?: KanbanSetting | null;
  /** Offers the grouped rows. An option the page has and this leaves out stays. */
  grouped?: GroupedSetting | null;
  /** Offers the cards display. `null` stops offering it. */
  cards?: CardsSetting | null;
  /** The display shown first, one the table offers. `null` goes back to the first offered. */
  defaultDisplay?: TableDisplayId | null;
  /** Replaces every view the page has. */
  views?: ViewsSetting | null;
  /** Changes nothing without a `summary`. */
  footer?: FooterSetting | null;
}

/** Options for `ConfigureTableView`. */
export interface ConfigureTableViewOpts extends MutationOpts {
  /** The name of the TableView block when the page holds several. */
  block?: string;
}

/**
 * Sets displays, named views and footer figures on the TableView of a page, checking each
 * against the columns of the table it reads: a kanban needs a single-choice column, a sum a
 * number or price column. A column that a view filters on, a figure's `where` reads or a grouping
 * counts is marked filterable when it is not, and one that a view sorts on or a grouping uses is
 * marked sortable, each with a `field_flag_set` warning. A footer figure also mounts the
 * controller's summary route when it does not serve it. A `kanban`, `grouped`, `card`, `displays`
 * or `footer` option the page writes as code is refused by name rather than overwritten;
 * `kanban: null`, `grouped: null` and `footer: null` still remove theirs. A display the table stops
 * offering is also taken off its views, its default display and the display phones open on, each with
 * a `setting_dropped` warning, or refused when one of these options is code. Nothing is written when
 * a choice is refused. When the page would not typecheck, or `expectedVersion` is stale, the page
 * is left as it is, but the marks and the summary route written to the controller stay.
 */
export const ConfigureTableView =
  InterfaceFunction<
    (
      page: PageRef,
      settings: TableViewSettings,
      opts?: ConfigureTableViewOpts,
    ) => Promise<OpResult<{ path: BlockPath }>>
  >();
