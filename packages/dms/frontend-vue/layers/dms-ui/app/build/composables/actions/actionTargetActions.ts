import {
  type ActionConfirm,
  isConfirmFrom,
} from "#dms-core/app/types/confirm-dialog";
import { namesRowField } from "#dms-core/app/utils/url-interpolation";
import type { CustomButton } from "../../../composables/table-view/types/custom-button";
import type { ActionTarget } from "../../../composables/table-view/types/action-target";
import type { CustomRowAction } from "../../../types/row-action";
import type { ActionTargetsConfig } from "./useActionTargets";
import type { createActionTargetRunner } from "./actionTargetConfirmation";
import type { TargetRows } from "./actionTargetRows";
import {
  type BulkSelection,
  bulkSelectionQuery,
  isBulkAction,
  isUrlTarget,
  targetForRow,
  targetWithSelection,
  withQuery,
} from "./bulkSelection";
import {
  hasMissingRowState,
  isDeepLinkAction,
} from "../table-view/utils/recordLink";
import { dropRowTokens } from "../../utils/urlVariables";
import {
  handleComponentTarget,
  type ComponentTargetContext,
} from "./actionTargetContainers";
import type { createSidePanelHandler } from "./actionTargetSidePanel";
import { detach } from "../detach";

/** What started an action besides its button or its row. */
export interface ActionStart {
  /** The page's address named it: nobody pressed anything on the page. */
  isFromLink?: boolean;
}

/** The targets that do something by themselves, rather than open or show it. */
const ACTING_TARGETS: ReadonlySet<ActionTarget["type"]> = new Set([
  "api",
  "exportJob",
  "download",
  "quickAction",
]);

/**
 * The confirmation an action runs after: its own, or one the DMS asks before
 * a link makes an action act that asks nothing itself.
 */
function confirmOf(
  { label, target }: Pick<CustomButton, "label" | "target">,
  declared: ActionConfirm | undefined,
  start?: ActionStart,
): ActionConfirm | undefined {
  if (declared || !start?.isFromLink || !ACTING_TARGETS.has(target.type))
    return declared;
  return {
    title: "$dms.link_action.title",
    description: "$dms.link_action.description",
    confirmLabel: label,
  };
}

function rowRun(
  action: CustomRowAction,
  rowData: Data | undefined,
  rowIdOf: TargetRows["rowIdOf"],
) {
  const id = rowIdOf(rowData);
  if (!isBulkAction(action) || id === undefined) {
    return { target: action.target, confirm: action.confirm, row: rowData };
  }
  const selection: BulkSelection = { ids: [id], count: 1 };
  const query = bulkSelectionQuery(selection);
  const { confirm } = action;
  const textParams = { count: selection.count };
  return {
    target: targetForRow(action.target, query),
    textParams,
    selection: isUrlTarget(action.target) ? undefined : selection,
    row: isUrlTarget(action.target) ? { ...rowData, ...textParams } : rowData,
    confirm:
      confirm && isConfirmFrom(confirm) && !namesRowField(confirm.from)
        ? { from: withQuery(confirm.from, query) }
        : confirm,
  };
}

export function createCustomActions(
  handleActionTarget: ReturnType<typeof createActionTargetRunner>,
  rowIdOf: TargetRows["rowIdOf"],
  toast: ReturnType<typeof useToast>,
  processI18n: ReturnType<typeof useTranslation>["processI18n"],
) {
  const handleCustomButton = (button: CustomButton, start?: ActionStart) => {
    if (button.disabled) {
      toast.add({
        color: Color.warning,
        title: processI18n(button.label),
        description: button.disabledReason
          ? processI18n(button.disabledReason)
          : undefined,
      });
      return;
    }
    detach(
      handleActionTarget(
        button.target,
        button.label,
        undefined,
        confirmOf(button, button.confirm, start),
        { refreshBlocks: button.refreshBlocks },
      ),
    );
  };
  const handleCustomRowAction = (
    action: CustomRowAction,
    rowData?: Data,
    start?: ActionStart,
  ) => {
    const { target, confirm, row, textParams, selection } = rowRun(
      action,
      rowData,
      rowIdOf,
    );
    detach(
      handleActionTarget(
        target,
        action.label,
        row,
        confirmOf(action, confirm, start),
        {
          deepLink: isDeepLinkAction(action),
          textParams,
          selection,
          keepsRow: !!selection,
        },
      ),
    );
  };
  const handleBulkCustomAction = (
    action: CustomRowAction,
    selection: BulkSelection,
  ) => {
    const query = bulkSelectionQuery(selection);
    const declared =
      action.confirm && isConfirmFrom(action.confirm)
        ? { from: withQuery(dropRowTokens(action.confirm.from), query) }
        : action.confirm;
    detach(
      handleActionTarget(
        targetWithSelection(action.target, query),
        action.label,
        { count: selection.count },
        declared,
        { selection },
      ),
    );
  };
  return { handleCustomButton, handleCustomRowAction, handleBulkCustomAction };
}

export function createMissingRowHandler(
  config: ActionTargetsConfig,
  processI18n: ReturnType<typeof useTranslation>["processI18n"],
  componentContext: ComponentTargetContext,
  handleSidePanelTarget: ReturnType<typeof createSidePanelHandler>,
) {
  return (action: CustomRowAction, id: string) => {
    if (!hasMissingRowState(action)) return;
    if (action.target.type === "drawer") {
      handleComponentTarget(
        {
          target: action.target,
          title: processI18n(action.target.title || action.label),
          description: processI18n(action.target.description || ""),
          containerId: `${config.pageId}-${config.componentId}-${action.target.type}`,
          deepLink: isDeepLinkAction(action),
          missingId: id,
        },
        componentContext,
      );
      return;
    }
    if (action.target.type !== "sidePanel") return;
    handleSidePanelTarget({
      target: action.target,
      title: processI18n(action.target.title || action.label),
      containerId: `${config.pageId}-${config.componentId}-${action.target.type}`,
      deepLink: isDeepLinkAction(action),
      missingId: id,
    });
  };
}
