import { getErrorPayload } from "../../build/composables/table-view/tableRowActionValues";

interface UseTableViewExportOptions {
  componentId?: string;
}

export const useTableViewExport = (options: UseTableViewExportOptions = {}) => {
  const { runJobOrThrow } = useExportJob();

  const exportAction = useEventedAction<unknown>({
    componentId: options.componentId,
    events: {
      start: TableViewEvents.EXPORT,
      success: TableViewEvents.EXPORT_SUCCESS,
      error: TableViewEvents.EXPORT_ERROR,
    },
  });

  async function exportTable(
    location: string,
    queryRequest: TableQueryParams,
    ids?: string[],
  ) {
    const query =
      ids && ids.length > 0 ? { ...queryRequest, ids } : queryRequest;
    await exportAction
      .execute(
        () =>
          runJobOrThrow({
            startUrl: `${location}/export/start`,
            startMethod: "GET",
            startQuery: query,
          }),
        {
          startPayload: { query: queryRequest, ids },
          successPayload: () => ({ query: queryRequest, ids }),
          errorPayload: (error) => ({
            query: queryRequest,
            ids,
            error: getErrorPayload(error),
          }),
        },
      )
      .catch(() => undefined);
  }

  return { exportTable };
};
