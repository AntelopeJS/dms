import type { CustomButtonSerialized } from "../../types/custom-button";
import type { TableViewRowActionOptionsSerialized } from "./option-row-actions";
import type { ComponentInfoSerialized } from "../../../component";
import type { FormPropsSerialized } from "../../form-types";
import type { QueryParamFilters, RouteParamFilters } from "./option-filtering";
import type {
  TableViewTabSerialized,
  TableViewViewsSerialized,
} from "./option-views";
import type { TableViewDisplayOptionSerialized } from "./option-displays";
import type { TableViewFormPageUrls } from "./option-forms";
import type { TableViewExpandableSerialized } from "./option-expandable";
import type { TableViewFooterSerialized } from "./option-footer";
import type { TableViewEmptyStatesSerialized } from "./option-empty-states";
import type { TableViewSearchSerialized } from "./option-search";
import type { TableViewSourceSerialized } from "../source";
import type { TableViewOptions } from "./option-contract";

/**
 * A table view's options as they reach the client. The server leaves out the
 * forms, buttons, tabs and views the caller lacks the permission for, and sends
 * `false` for a built-in row action.
 */
export interface TableViewOptionsSerialized
  extends
    Omit<
      TableViewOptions,
      | "columns"
      | "customButtons"
      | "rowActions"
      | "kanban"
      | "displays"
      | "formSlots"
      | "forms"
      | "expandable"
      | "tabs"
      | "tabsFrom"
      | "views"
      | "footer"
      | "emptyStates"
    >,
    TableViewSearchSerialized {
  /**
   * Whether the controller mounts the three routes of
   * `TableViewRoutes.ExportRoutes`, and the caller may export.
   */
  enableTableExport: boolean;
  /** Whether the controller mounts both the `import` and the `new` routes, and the caller may add rows. */
  enableTableImport: boolean;
  customButtons?: CustomButtonSerialized[];
  /**
   * Filters set when the table opens. One without a `value` opens the filters
   * row, for the user to fill it in.
   */
  defaultFilters?: Array<{ accessorKey: string; value?: string; mode: string }>;
  rowActions?: TableViewRowActionOptionsSerialized;
  /**
   * The generated forms, under `new`, `edit` and `view`. A form the caller
   * lacks the permission for is unset.
   */
  formComponents: Record<
    string,
    ComponentInfoSerialized<FormPropsSerialized> | undefined
  >;
  /** The sort while the user has picked none, ascending without `desc`. */
  defaultSort?: { field: string; desc?: boolean };
  /** Filters by name of a parameter of the page's query string. */
  queryParamFilters?: QueryParamFilters;
  /** Filters by name of a parameter of the page's slug. */
  routeParamFilters?: RouteParamFilters;
  /** The declared tabs, or the ones `tabsFrom` read from the rows. */
  tabs?: TableViewTabSerialized[];
  /**
   * Every display the table view offers, in the switcher's order. The `kanban`,
   * `grouped` and `card` options travel in the `options` of their display.
   */
  displays?: TableViewDisplayOptionSerialized[];
  /**
   * Resolved page-mode form URLs. Server-computed, so the frontend navigates to
   * the very URLs the form sub-pages were registered under instead of rebuilding
   * them from the browser path. Absent when the container is not a page.
   */
  formPages?: TableViewFormPageUrls;
  expandable?: TableViewExpandableSerialized;
  views?: TableViewViewsSerialized;
  footer?: TableViewFooterSerialized;
  emptyStates?: TableViewEmptyStatesSerialized;
  /** Where a `TableView.fromSource` table reads its rows. */
  source?: TableViewSourceSerialized;
  /**
   * Key of the table view in its page, which prefixes its URL keys
   * (`?<tableId>.view=`). Set per request.
   */
  tableId?: string;
  /**
   * The table view is the only one its page carries: the short URL keys
   * (`?view=`, `?tab=`) are its own. Set per request.
   */
  isSoleTableView?: boolean;
}
