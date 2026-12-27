/** The field a row is identified by when a table view sets no `rowIdKey`. */
export const DEFAULT_ROW_ID_FIELD = "_id";

/** The most rows a table lists per page, whoever picks the size. */
export const MAX_TABLE_PAGE_SIZE = 50;

export type { TableViewRowActionOptions } from "./internal/option-row-actions";

export type { TableViewRowActionOptionsSerialized } from "./internal/option-row-actions";

export type { TableViewTabFilter } from "./internal/option-views";

export type { TableViewSort } from "./internal/option-views";

export type { TableViewColumnsState } from "./internal/option-views";

export type { TableViewColumnsOptions } from "./internal/option-views";

export type { TableViewDensity } from "./internal/option-views";

export type { TableViewRowClick } from "./internal/option-views";

export type { TableViewViewState } from "./internal/option-views";

export type { TableViewView } from "./internal/option-views";

export type { TableViewViewSerialized } from "./internal/option-views";

export type { TableViewViewsLayout } from "./internal/option-views";

export type { TableViewViewsOptions } from "./internal/option-views";

export type { TableViewViewsSerialized } from "./internal/option-views";

export type { TableViewTab } from "./internal/option-views";

export type { TableViewTabNavBadge } from "./internal/option-views";

export type { TableViewTabSerialized } from "./internal/option-views";

export type { TableViewLayout } from "./internal/option-filtering";

export type { TableViewQuickFilterMode } from "./internal/option-filtering";

export type { TableViewQuickFilter } from "./internal/option-filtering";

export type { TableViewPaginationMode } from "./internal/option-filtering";

export type { TableViewReorderOptions } from "./internal/option-filtering";

export type { TableViewSearchSerialized } from "./internal/option-search";

export type { TableViewSummaryOperation } from "./internal/option-footer";

export type { TableViewSummaryFormat } from "./internal/option-footer";

export type { TableViewFooterSummary } from "./internal/option-footer";

export type { TableViewFooterSummarySerialized } from "./internal/option-footer";

export type { TableViewFooterOptions } from "./internal/option-footer";

export type { TableViewFooterSerialized } from "./internal/option-footer";

export type { TableViewEmptyState } from "./internal/option-empty-states";

export type { TableViewEmptyStates } from "./internal/option-empty-states";

export type { TableViewEmptyStateSerialized } from "./internal/option-empty-states";

export type { TableViewEmptyStatesSerialized } from "./internal/option-empty-states";

export type { TableViewCardOptions } from "./internal/option-displays";

export type { TableViewCardOptionsSerialized } from "./internal/option-displays";

export type { KanbanOptionsSerialized } from "./internal/option-displays";

export type { TableViewDisplayCapabilities } from "./internal/option-displays";

export type { TableViewDisplayOption } from "./internal/option-displays";

export type { TableViewDisplayOptionSerialized } from "./internal/option-displays";

export type { TableViewExpandableField } from "./internal/option-expandable";

export type { TableViewExpandedDefault } from "./internal/option-expandable";

export type { TableViewExpandableBehavior } from "./internal/option-expandable";

export type { TableViewExpandableFields } from "./internal/option-expandable";

export type { TableViewExpandableComponent } from "./internal/option-expandable";

export type { TableViewExpandableOptions } from "./internal/option-expandable";

export type { TableViewExpandableSerialized } from "./internal/option-expandable";

export type { TableViewOptionsSerialized } from "./internal/option-serialized";

export type { FormContainerPageTexts } from "./internal/option-forms";

export type { FormContainerPageConfig } from "./internal/option-forms";

export type { FormContainerPages } from "./internal/option-forms";

export type { FormContainer } from "./internal/option-forms";

export type { TableViewFormSetup } from "./internal/option-forms";

export type { TableViewFormPageUrls } from "./internal/option-forms";

export type { QueryParamFilter } from "./internal/option-filtering";

export type { QueryParamFilters } from "./internal/option-filtering";

export type { RouteParamFilter } from "./internal/option-filtering";

export type { RouteParamFilters } from "./internal/option-filtering";

/** Id of the built-in grid display. */
export const TABLE_DISPLAY_ID = "table";

/** Id of the built-in kanban display. */
export const KANBAN_DISPLAY_ID = "kanban";

/** Id of the built-in card grid display. */
export const CARDS_DISPLAY_ID = "cards";

/** Id of the built-in grouped display (see `grouped`). */
export const GROUPED_DISPLAY_ID = "grouped";

export type { KanbanOptions } from "./internal/option-displays";

export type { TableViewGroupBy } from "./internal/option-displays";

export type { TableViewGroupOrder } from "./internal/option-displays";

export type { GroupedOptions } from "./internal/option-displays";

export type { TableViewLiveHoldOptions } from "./internal/option-live-hold";

export type { TableViewOptions } from "./internal/option-contract";
