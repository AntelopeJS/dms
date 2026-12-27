import type {
  TableRowActionsConfig,
  TableRowActionServices,
  BulkActionConfig,
  ConfirmedRun,
} from "./tableRowActionTypes";
import { TableViewEvents } from "../../../composables/table-view/types";
import {
  bulkActionQuery,
  bulkActionOutcome,
  bulkActionShortfall,
  type BulkActionOutcome,
} from "./utils/bulkActions";
import {
  ConfirmActionError,
  type ConfirmValues,
  type ConfirmPartialOutcome,
} from "../../../composables/confirm/types";
import { getErrorPayload } from "./tableRowActionValues";
export type TableRowActionErrorHandler = (
  error: Parameters<ApiErrorPresenter["presentError"]>[0],
  title?: string,
) => void;
const createBulkRequest = (config: TableRowActionsConfig) => {
  const bulkAction = useEventedAction<unknown>({
    componentId: config.componentId,
    events: {
      start: TableViewEvents.ROW_DELETE,
      success: TableViewEvents.ROW_DELETE_SUCCESS,
      error: TableViewEvents.ROW_DELETE_ERROR,
    },
  });

  const requestBulkAction = async (
    ids: string[],
    bulkConfig: BulkActionConfig,
    values: ConfirmValues = {},
  ): Promise<BulkActionOutcome> => {
    const hasValues = Object.keys(values).length > 0;
    const response = await bulkAction.execute(
      () => {
        const request: NonNullable<Parameters<typeof config.api>[1]> = {
          method: bulkConfig.method,
          query: bulkActionQuery(bulkConfig.queryKey, ids),
        };
        if (hasValues) request.body = values;
        return config.api(`${config.location}/${bulkConfig.kind}`, request);
      },
      {
        startPayload: { ids },
        successPayload: () => ({ ids }),
        errorPayload: (error) => ({ ids, error: getErrorPayload(error) }),
      },
    );
    return bulkActionOutcome(response, ids.length);
  };

  return requestBulkAction;
};
const createBulkReporter = (
  config: TableRowActionsConfig,
  services: TableRowActionServices,
) => {
  const { toast, t, processI18n } = services;
  const reportBulkSuccess = (
    processed: number,
    actionConfig: boolean | RowActionConfig | undefined,
    bulkConfig: BulkActionConfig,
    description?: string,
  ) => {
    const { successMessage } = normalizeActionConfig(actionConfig);
    toast.add({
      color: description ? Color.warning : Color.success,
      title: successMessage
        ? processI18n(successMessage, { count: processed })
        : t(bulkConfig.successKey, { count: processed }, processed),
      description,
    });
    config.refreshCallback?.();
  };

  return reportBulkSuccess;
};
export const createTableRowBulkOutcomes = (
  config: TableRowActionsConfig,
  services: TableRowActionServices,
  handleApiError: TableRowActionErrorHandler,
) => {
  const { t } = services;
  const errorPresenter = useApiErrorPresenter();
  const requestBulkAction = createBulkRequest(config);
  const reportBulkSuccess = createBulkReporter(config, services);
  const bulkActionRun =
    (
      ids: string[],
      actionConfig: boolean | RowActionConfig | undefined,
      bulkConfig: BulkActionConfig,
    ): ConfirmedRun =>
    async (
      values: ConfirmValues,
    ): Promise<ConfirmPartialOutcome | undefined> => {
      const outcome = await requestBulkAction(ids, bulkConfig, values);
      const shortfall = bulkActionShortfall(bulkConfig.kind, outcome, t);
      if (outcome.processed === 0 && shortfall) {
        throw new ConfirmActionError({
          fallbackKey: `dms.table.bulk_refused.${bulkConfig.kind}`,
          params: { count: outcome.skipped },
        });
      }
      reportBulkSuccess(outcome.processed, actionConfig, bulkConfig);
      if (shortfall) return { partial: shortfall };
    };

  const running = new Set<string>();

  const performDirectBulkAction = async (
    ids: string[],
    actionConfig: boolean | RowActionConfig | undefined,
    bulkConfig: BulkActionConfig,
  ): Promise<boolean> => {
    const run = JSON.stringify([bulkConfig.kind, ids]);
    if (running.has(run)) return false;
    running.add(run);
    let outcome: BulkActionOutcome;
    try {
      outcome = await requestBulkAction(ids, bulkConfig);
    } catch (error) {
      handleApiError(error, bulkConfig.errorKey);
      return false;
    } finally {
      running.delete(run);
    }
    const shortfall = bulkActionShortfall(bulkConfig.kind, outcome, t);
    if (outcome.processed === 0) {
      errorPresenter.presentError(null, {
        fallbackKey: `dms.table.bulk_refused.${bulkConfig.kind}`,
        params: { count: outcome.skipped },
      });
      return false;
    }
    reportBulkSuccess(
      outcome.processed,
      actionConfig,
      bulkConfig,
      shortfall && `${shortfall.title} ${shortfall.description ?? ""}`.trim(),
    );
    return true;
  };

  return { bulkActionRun, performDirectBulkAction };
};
