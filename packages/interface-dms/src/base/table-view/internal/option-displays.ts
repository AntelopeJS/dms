/** @internal @packageDocumentation */
import type { Component, ComponentInfoSerialized } from "../../../component";

/**
 * The card the `kanban` and `cards` displays draw for each row. Left out,
 * a card shows the row's label and its first few listable columns (on the
 * board, besides the one it groups on).
 */
export interface TableViewCardOptions {
  /**
   * Columns shown on the card below its title (`labelKey`), each value
   * drawn like a cell: through its column's `display`, else its data type.
   * Registration refuses a name the controller has no column for.
   */
  fields?: string[];
  /**
   * Frontend component drawing the whole card, resolved by name from the
   * global registry; its directory must be declared globally. Both displays
   * hand it the same props: `row`, `rowId`, `columns`, `labelKey`, `actions`
   * (the table's row actions), `selected` and `select(value?)` (the row's
   * selection), and `open()` (what a click on the row does). The kanban adds
   * `groupValue`, the value of the column the card sits in; the `cards`
   * display of a hand-ordered table (`reorder`) adds `reorder`, the card's
   * move handle (`{ enabled, dragging, handle }`, `handle` bound with
   * `v-bind` on a button).
   */
  component?: Component;
  /**
   * `cards` display only: the narrowest a card gets, as a CSS length
   * (`"300px"`, `"20rem"`). Defaults to `"230px"`. The row fits as many
   * cards of that width as it can and stretches them to fill it; a list too
   * short to fill a row stretches its cards up to twice that width.
   */
  minWidth?: string;
  /**
   * `cards` display only: the height of a placeholder card while the page
   * loads, as a CSS length (`"260px"`). Left out, a placeholder is as tall as
   * the built-in card. A `component` taller than that sets it to its own
   * height, so the pagination footer below the grid stands where the loaded
   * cards put it. The cards themselves keep their own height.
   */
  skeletonHeight?: string;
}

/** The card of the `kanban` and `cards` displays as it reaches the client. */
export interface TableViewCardOptionsSerialized {
  /**
   * Columns shown on the card below its title. Without it the card shows its
   * first few listable columns.
   */
  fields?: string[];
  /** Frontend component drawing the whole card. */
  component?: ComponentInfoSerialized;
  /**
   * `cards` display only: the narrowest a card gets, as a CSS length. Defaults
   * to `"230px"`.
   */
  minWidth?: string;
  /**
   * `cards` display only: the height of a placeholder card while the page
   * loads, as a CSS length.
   */
  skeletonHeight?: string;
}

/** The kanban options as its display entry carries them. */
export interface KanbanOptionsSerialized extends Omit<KanbanOptions, "card"> {
  /** The table view's `card` option, which the `cards` display shares. */
  card?: TableViewCardOptionsSerialized;
}

/**
 * The controls the table draws around a display. A control the display cannot
 * honour is turned off here; the others keep showing.
 */
export interface TableViewDisplayCapabilities {
  /**
   * The menu that shows, hides and orders the columns. Defaults to `false`,
   * and to `true` for the `table` and `grouped` displays.
   */
  columnManagement?: boolean;
  /** The filters button and the filters row. Defaults to `true`. */
  filters?: boolean;
  /** The search field. Defaults to `true`. */
  search?: boolean;
  /** The sort menu. Defaults to `true`, and to `false` for `grouped`. */
  sorting?: boolean;
  /** The table's `tabs`. Defaults to `true`, and to `false` for `kanban`. */
  tabs?: boolean;
  /**
   * Whether the table keeps its own chrome (caption, toolbar, tabs, filters
   * row, bulk bar) around a display that draws a complete interface itself.
   * Defaults to true.
   */
  header?: boolean;
}

/**
 * A display a table view offers besides its grid: a built-in one by its id
 * (`"cards"`), or a module's, named `<module>:<id>` (`"saas:plan-cards"`) and
 * registered on the frontend with `registerTableViewDisplay`.
 */
export interface TableViewDisplayOption {
  /**
   * `"table"`, `"cards"`, `"kanban"` or `"grouped"`, or the id a module
   * registered its display under. Registration refuses any other id not written
   * `<module>:<id>`.
   */
  id: string;
  /** Handed to the display as they are, in its `context.options`. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Display plugins own their option schemas.
  options?: Record<string, unknown>;
  /**
   * Frontend component drawing the display, resolved by name from the global
   * registry. It wins over the one registered under `id`. Registration refuses
   * one on a built-in display.
   */
  component?: Component;
  /**
   * `true` when the display reads the rows itself: the table then sends no list
   * request while it is open. Defaults to `false`, and to `true` for `kanban`.
   */
  selfManagedData?: boolean;
  /** Overrides, one by one, the controls shown around the display. */
  capabilities?: TableViewDisplayCapabilities;
}

/** A display as it reaches the client. */
export interface TableViewDisplayOptionSerialized extends Omit<
  TableViewDisplayOption,
  "component"
> {
  /**
   * Frontend component drawing the display, resolved by name from the global
   * registry. It wins over the one registered under `id`.
   */
  component?: ComponentInfoSerialized;
}

/** The kanban board of a table view: a column per value of one field. */
export interface KanbanOptions {
  /**
   * Field used to group cards into kanban columns. Must be declared as a
   * @Column with a non-multiple SelectType (one column per item), a
   * BooleanType (two columns), or a StatusType (one column per status). This
   * is the default; users can switch to any other eligible field from the
   * board. Declare each of these columns `filterable: true`: a column of the
   * board lists its cards with a filter on the field, and the list route
   * ignores a filter on a column that is not filterable.
   */
  groupByField: string;
  /**
   * Allow dragging cards between columns to update the group field.
   * Defaults to true.
   */
  draggable?: boolean;
  /**
   * CSS max-height of a kanban column card list before it scrolls
   * (e.g. "60vh", "480px"). Defaults to "60vh". The number of items fetched
   * per column follows the user-adjustable table page size preference.
   */
  columnMaxHeight?: string;
}

/** How the `grouped` display cuts the rows into groups. */
export type TableViewGroupBy = "value" | "day" | "week";

/**
 * The order of the `grouped` display's groups: `"items"`, the order of the
 * `items` of the column's `SelectType` (the badge), as the kanban's columns
 * follow it; or the stored values themselves, in the order wanted.
 */
export type TableViewGroupOrder = "items" | (string | number | boolean)[];

/**
 * The `grouped` display: the table's own columns, with a header row before
 * each group of rows sharing a value of `groupByField` (a status, a day of a
 * date). The rows are listed sorted on that column and paged as usual, and a
 * page starting inside a group repeats its header on top. No aggregates.
 */
export interface GroupedOptions {
  /**
   * Column the rows are grouped on. It must be a `@Sortable()` column: the
   * list sorts on it so a group's rows follow each other.
   */
  groupByField: string;
  /**
   * `value` (the default): one group per value; `day` or `week`: one group
   * per calendar day or week of a date column.
   */
  by?: TableViewGroupBy;
  /**
   * The order of the groups, with `by: "value"` only. Left out, the groups
   * follow the sort on the stored value (alphabetical for a text). The list
   * route reads each group's rows in this order across pages, so the first
   * page opens on the first group; rows holding a value the order leaves
   * out, or none, follow in the sort's order. Applies to `groupByField`:
   * grouped on another column from the options menu, the rows follow that
   * column's badge with `"items"`, its sort with a list of values.
   */
  order?: TableViewGroupOrder;
  /** A click on a group header folds its rows. Off by default. */
  collapsible?: boolean;
  /**
   * Group headers show how many rows the group holds. Off by default. It needs
   * a `filterable` `groupByField`: on another column every group would count
   * every row.
   */
  count?: boolean;
  /**
   * The rows the table's `pinnedRows` accepts lead the display as a group
   * of their own, before the others, as they lead the grid: within the page
   * the list route answers. They leave their value's group on that page.
   * The group folds like the others, and with `count` its header shows how
   * many rows it holds on the page. Registration throws without
   * `pinnedRows`.
   */
  pinned?: boolean;
  /**
   * Heading of the pinned group (`$`: i18n key), "Pinned" when left out:
   * `"Overdue"`, `"$orders.late"`.
   */
  pinnedLabel?: string;
}
