import { refDebounced } from "@vueuse/core";
import type { TableViewListResponse } from "../../../composables/table-view/types";
import {
  buildTableCountQueries,
  isCountNarrowed,
  VIEW_COUNT_ID_PREFIX,
  type TableCountState,
} from "./utils/tableCounts";
import { viewFilters } from "./utils/views";
import type { TableViewItem } from "../../components/table/TableViews.vue";
import { useTableCountsData } from "./useTableListData";
import type { TableViewScope } from "./tableViewScope";

export function useTableViewCountsQuery<T extends Data>(
  scope: Pick<
    TableViewScope<T>,
    | "urlFilters"
    | "tabs"
    | "querySorting"
    | "views"
    | "pinnedFilters"
    | "filterState"
  >,
) {
  const { queryParamHiddenFilters, routeParamHiddenFilters } = scope.urlFilters;
  const { activeTabFilters, resolvedTabs } = scope.tabs;
  const { effectiveColumnFilters, effectiveGlobalFilter } = scope.querySorting;
  const { tableViewItems, activeViewId, viewChange } = scope.views;
  const { pinnedDefaultFilters } = scope.pinnedFilters;
  const { showArchived } = scope.filterState;
  const scopeFilters = computed<TableFilter[]>(() => [
    ...queryParamHiddenFilters.value,
    ...routeParamHiddenFilters.value,
  ]);
  const countState = computed<TableCountState>(() => ({
    scopeFilters: scopeFilters.value,
    tabFilters: activeTabFilters.value,
    columnFilters: effectiveColumnFilters.value,
    search: effectiveGlobalFilter.value,
    showArchived: showArchived.value,
  }));
  const isCountStateNarrowed = computed(() =>
    isCountNarrowed(countState.value),
  );

  const COUNTS_DEBOUNCE_MS = 200;
  const debouncedCountsQuery = refDebounced(
    computed(() =>
      buildTableCountQueries({
        ...countState.value,
        tabs: resolvedTabs.value
          .filter((tab) => !tab.to)
          .map((tab) => ({
            id: tab.id,
            filters: tab.filters,
            hasNavBadge: !!tab.navBadge,
          })),
        views: tableViewItems.value
          .filter((view) => view.count)
          .map((view) => ({
            id: view.id,
            filters: viewFilters(view, pinnedDefaultFilters),
            search: view.search,
          })),
        activeViewId:
          viewChange.value === "diverged" ? undefined : activeViewId.value,
      }),
    ),
    COUNTS_DEBOUNCE_MS,
  );
  const tabCountsQuery = computed(() => debouncedCountsQuery.value);
  return { tabCountsQuery, isCountStateNarrowed };
}

/**
 * The counts of a table view's tabs, read in the browser.
 *
 * The counters are still on their way while there is no answer yet and no
 * failure: a request that failed leaves `data` null as a pending one does, so
 * it would draw the counters' skeleton for good.
 */
export function useTableViewCountsData<T extends Data>(
  scope: Pick<
    TableViewScope<T>,
    | "configuration"
    | "rows"
    | "countsQuery"
    | "query"
    | "liveHold"
    | "views"
    | "props"
  >,
) {
  const { componentId, pageId } = scope.configuration;
  const { tableRows } = scope.rows;
  const { tabCountsQuery } = scope.countsQuery;
  const { archiveQuery } = scope.query;
  const { liveHold } = scope.liveHold;
  const { tableViewItems, canSaveViews } = scope.views;
  const { props } = scope;
  const tabCounts = useTableCountsData<T>({
    componentId,
    pageId,
    rows: tableRows,
    queries: tabCountsQuery,
    archiveQuery,
    heldQuery: liveHold.heldQuery,
  });
  const { data: tabCountsData, status: tabCountsStatus } = tabCounts;
  const refreshTabCounts: typeof tabCounts.refresh = (...args) =>
    tabCounts.refresh(...args);

  const areCountsPending = computed(
    () => tabCountsData.value == null && tabCountsStatus.value !== "error",
  );

  const viewItems = computed<TableViewItem[]>(() =>
    tableViewItems.value.map((view) => ({
      id: view.id,
      label: view.label,
      icon: view.icon,
      tone: view.tone,
      dot: view.dot,
      isUserView: view.isUserView,
      count: view.count
        ? tabCountsData.value?.[`${VIEW_COUNT_ID_PREFIX}${view.id}`]
        : undefined,
      countPending: !!view.count && areCountsPending.value,
    })),
  );
  const viewsLayout = props.views?.layout ?? "tabs";
  const hasViews =
    !!props.views && (props.views.items.length > 0 || canSaveViews);
  return {
    refreshTabCounts,
    tabCountsData,
    areCountsPending,
    viewItems,
    viewsLayout,
    hasViews,
  };
}

export function useTableViewLinkCounts<T extends Data>(
  scope: Pick<TableViewScope<T>, "tabs" | "rows">,
) {
  const { resolvedTabs } = scope.tabs;
  const { $authFetch } = scope.rows;
  const linkTabCounts = ref<Record<string, number>>({});

  const linkTabCountsLoaded = ref(false);
  const LINK_TAB_COUNT_QUERY = { limit: 1, offset: 0, showArchived: false };

  let latestRead = 0;
  const refreshLinkTabCounts = async () => {
    latestRead += 1;
    const read = latestRead;
    const linked = resolvedTabs.value.filter((tab) => tab.to && tab.countFrom);
    if (linked.length === 0) {
      linkTabCountsLoaded.value = true;
      return;
    }
    const entries = await Promise.all(
      linked.map(async (tab) => {
        try {
          const response = await $authFetch<TableViewListResponse<unknown>>(
            `${tab.countFrom}/list`,
            { query: LINK_TAB_COUNT_QUERY },
          );
          return [tab.id, response.total] as const;
        } catch {
          return undefined;
        }
      }),
    );
    if (read !== latestRead) return;
    linkTabCounts.value = Object.fromEntries(
      entries.filter((entry) => entry !== undefined),
    );
    linkTabCountsLoaded.value = true;
  };
  return { refreshLinkTabCounts, linkTabCountsLoaded, linkTabCounts };
}
