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
import type { TableViewSourceSerialized } from "../source";
import type { TableViewOptions } from "./option-contract";

export interface TableViewOptionsSerialized extends Omit<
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
> {
  enableTableExport: boolean;
  /** Whether the controller mounts both the `import` and the `new` routes, and the caller may add rows. */
  enableTableImport: boolean;
  /** Whether the controller declares `@Searchable` fields to search in. */
  searchable: boolean;
  customButtons?: CustomButtonSerialized[];
  defaultFilters?: Array<{ accessorKey: string; value?: string; mode: string }>;
  rowActions?: TableViewRowActionOptionsSerialized;
  formComponents: Record<
    string,
    ComponentInfoSerialized<FormPropsSerialized> | undefined
  >;
  defaultSort?: { field: string; desc?: boolean };
  queryParamFilters?: QueryParamFilters;
  routeParamFilters?: RouteParamFilters;
  tabs?: TableViewTabSerialized[];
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
