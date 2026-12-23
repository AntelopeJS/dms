import { buildTableQuery } from "./utils/tableQuery";
import { isSameSorting } from "./utils/sortableColumns";
import {
  rowSidePanelOwnerKey,
  useRowSidePanelContent,
} from "#dms-ui/app/build/composables/layout/rowSidePanel";
import { useTemplateRef, type ComponentPublicInstance } from "vue";
import { useUserRealtime } from "#dms-core/app/composables/realtime/useUserRealtime";
import { useRefreshTriggers } from "../blocks/useRefreshTriggers";
import { refreshPageBlocks } from "../../../utils/blockRefresh";
import { useTableLiveHold } from "./useTableLiveHold";
import { useTableDataChanges } from "../../../composables/table-view/useTableDataChanges";
import type { TableViewScope } from "./tableViewScope";

export function useTableViewLiveHold<T extends Data>(
  scope: Pick<
    TableViewScope<T>,
    | "configuration"
    | "rows"
    | "querySorting"
    | "defaultSorting"
    | "queryFilters"
    | "query"
    | "props"
    | "deferred"
  >,
) {
  const { pageId, componentId } = scope.configuration;
  const { tableRows } = scope.rows;
  const { effectiveGlobalFilter, effectiveSorting, effectiveColumnFilters } =
    scope.querySorting;
  const { defaultSortState } = scope.defaultSorting;
  const { hiddenFilters } = scope.queryFilters;
  const { archiveQuery } = scope.query;
  const { props } = scope;
  const { deferred } = scope;
  const rowSidePanel = useRowSidePanelContent();
  const rowSidePanelOwner = rowSidePanelOwnerKey(
    pageId ?? "",
    componentId ?? "",
  );
  const openRowId = computed(() =>
    rowSidePanel.value?.ownerKey === rowSidePanelOwner
      ? rowSidePanel.value.rowKey
      : undefined,
  );
  const openRowDrawers = ref(0);
  const openRowDrawer = () => {
    openRowDrawers.value += 1;
    return () => {
      openRowDrawers.value -= 1;
    };
  };

  const NEW_ROWS_COUNT_ID = "liveHold:new";
  const tableRoot = useTemplateRef<ComponentPublicInstance>("tableRoot");
  const liveHold = useTableLiveHold({
    liveHold: props.liveHold,
    gate: () => deferred.liveGate,
    signals: {
      isRowOpen: () =>
        openRowId.value !== undefined || openRowDrawers.value > 0,
      isSearching: () => !!effectiveGlobalFilter.value,
      isSorted: () => !isSameSorting(effectiveSorting.value, defaultSortState),
      tableElement: () => {
        const element: unknown = tableRoot.value?.$el;
        return element instanceof HTMLElement ? element : null;
      },
    },

    newRows: {
      heldList: () => deferred.data.value,
      countNow: async (signal) => {
        const counts = await tableRows.countBatch(
          [
            {
              id: NEW_ROWS_COUNT_ID,
              query: {
                ...buildTableQuery({
                  pagination: { pageIndex: 0, pageSize: 0 },
                  sorting: [],
                  columnFilters: effectiveColumnFilters.value,
                  hiddenFilters: hiddenFilters.value,
                  globalFilter: effectiveGlobalFilter.value,
                }),
                ...archiveQuery.value,
              },
            },
          ],
          signal,
        );
        return counts[NEW_ROWS_COUNT_ID];
      },
    },
  });
  return { liveHold, openRowId, openRowDrawer, tableRoot };
}

export function useTableViewRefresh<T extends Data>(
  scope: Pick<
    TableViewScope<T>,
    | "configuration"
    | "countsData"
    | "linkCounts"
    | "grouping"
    | "footer"
    | "listState"
    | "props"
    | "rowRealtime"
  >,
) {
  const { location } = scope.configuration;
  const { realtimeRowTopic } = scope.rowRealtime;
  const { refreshTabCounts } = scope.countsData;
  const { refreshLinkTabCounts } = scope.linkCounts;
  const { refreshGroupCounts } = scope.grouping;
  const { refreshSummaries, activeDisplayRef } = scope.footer;
  const { refresh } = scope.listState;
  const { props } = scope;
  const { notifyTableDataChanged } = useTableDataChanges();
  const refreshCounts = async () => {
    notifyTableDataChanged(location);
    await Promise.all([
      refreshTabCounts(),
      refreshLinkTabCounts(),
      refreshGroupCounts(),
      refreshSummaries(),
    ]);
  };
  const refreshAll = async () => {
    await Promise.all([
      refresh(),
      refreshCounts(),
      activeDisplayRef.value?.refresh?.(),
    ]);
  };

  const liveGate = useRefreshTriggers(props.realtimeTopic, () => refreshAll(), {
    pageTopics: useUserRealtime().pageTopics,
    isFollowed: (topic) =>
      topic === realtimeRowTopic.value ||
      [props.realtimeTopic].flat().includes(topic),
  });

  const refreshByUser = () => {
    liveGate.acknowledge();
    return refreshAll();
  };

  const refreshAfterWrite = () => refreshPageBlocks();
  return {
    liveGate,
    refreshCounts,
    refreshAfterWrite,
    refreshAll,
    refreshByUser,
  };
}
