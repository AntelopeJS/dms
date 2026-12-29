import type { TableRowActionsConfig } from "./tableRowActionTypes";
import type { FormProps } from "../../../composables/form/types";
import { TableViewEvents } from "../../../composables/table-view/types";
import {
  getItemId,
  DEFAULT_ROW_ID_KEY,
  getErrorPayload,
} from "./tableRowActionValues";
import type { createTableRowNavigation } from "./tableRowActionNavigation";
type RowActionEventPrefix =
  "ROW_CLICK" | "ROW_EDIT" | "ROW_ADD" | "ROW_DUPLICATE";

export const createTableRowEvents = <T extends Data>(
  config: TableRowActionsConfig,
  navigation: ReturnType<typeof createTableRowNavigation<T>>,
) => {
  const { openRowByIdImpl, editRowImpl, newRowImpl, duplicateRowImpl } =
    navigation;
  const rowAction = (name: RowActionEventPrefix) =>
    useEventedAction<unknown>({
      componentId: config.componentId,
      events: {
        start: TableViewEvents[name],
        success: TableViewEvents[`${name}_SUCCESS`],
        error: TableViewEvents[`${name}_ERROR`],
      },
    });
  const rowClickAction = rowAction("ROW_CLICK");
  const rowEditAction = rowAction("ROW_EDIT");
  const rowAddAction = rowAction("ROW_ADD");
  const rowDuplicateAction = rowAction("ROW_DUPLICATE");

  const openRowById = (itemId: string, item?: T) =>
    rowClickAction.execute(async () => openRowByIdImpl(itemId, item), {
      startPayload: { row: item },
      successPayload: () => ({ row: item }),
      errorPayload: (error) => ({ row: item, error: getErrorPayload(error) }),
    });

  const openRow = (item: T) => {
    const itemId = getItemId(item, config.rowIdKey ?? DEFAULT_ROW_ID_KEY);
    return itemId ? openRowById(itemId, item) : undefined;
  };

  const editRow = (item: T) =>
    rowEditAction.execute(async () => editRowImpl(item), {
      startPayload: { row: item },
      successPayload: () => ({ row: item }),
      errorPayload: (error) => ({ row: item, error: getErrorPayload(error) }),
    });

  const newRow = (submitDefaults?: FormProps["submitDefaults"]) =>
    rowAddAction.execute(async () => newRowImpl(submitDefaults), {
      startPayload: { action: "new" },
      successPayload: () => ({ action: "new" }),
      errorPayload: (error) => ({
        action: "new",
        error: getErrorPayload(error),
      }),
    });

  const duplicateRow = (itemId: string) =>
    rowDuplicateAction.execute(async () => duplicateRowImpl(itemId), {
      startPayload: { action: "duplicate", sourceId: itemId },
      successPayload: () => ({ action: "duplicate", sourceId: itemId }),
      errorPayload: (error) => ({
        action: "duplicate",
        sourceId: itemId,
        error: getErrorPayload(error),
      }),
    });

  return { openRowById, openRow, editRow, newRow, duplicateRow };
};
