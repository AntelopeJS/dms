import { applyButtonAvailability } from "../../../component-options/internal/button-availability";
import type { ComponentFilterContext } from "../../../component";
import type {
  ActionTarget,
  ActionTargetSerialized,
} from "../../../component-options/action-target";
import type {
  ActionConfirm,
  ActionConfirmSerialized,
} from "../../../component-options/confirm-dialog";
import { confirmBlock } from "../../../component-options/internal/confirm-dialog";
import {
  serveConfirmBlock,
  serveTargetBlock,
} from "../../../page/internal/embedded-blocks";
import { targetBlock } from "../../../component-options/internal/action-target";
import { holdsPermissionGate } from "../../../internal/permission-gate";
import type { PermissionGate } from "../../../permission-gate";
import { HasPermission } from "../../../permissions";
import type {
  CustomButton,
  CustomButtonSerialized,
} from "../../types/custom-button";
import type {
  CustomRowActionSerialized,
  RowActionConfigSerialized,
  RowActionRule,
} from "../../types/row-action";
import type {
  TableViewRowActionOptions,
  TableViewRowActionOptionsSerialized,
} from "../options";
import { extractRuleFromConfig } from "./row-rules";
import { isObject } from "../../../utils/internal/type-check";

/** The table view actions whose permission shapes what a request is served. */
const GRANTED_ACTIONS = [
  "add",
  "edit",
  "delete",
  "view",
  "archive",
  "restore",
  "viewArchived",
  "export",
] as const;

/**
 * Whether the caller holds each table view action.
 *
 * @internal
 */
export type TableViewGrants = Record<(typeof GRANTED_ACTIONS)[number], boolean>;

/**
 * The table view actions the caller holds, checked one after the other.
 *
 * @internal
 */
export async function resolveTableViewGrants(
  permissions: Set<string>,
  permissionId: string,
): Promise<TableViewGrants> {
  const holds = (action: (typeof GRANTED_ACTIONS)[number]) =>
    HasPermission(permissions, `${permissionId}.${action}`);
  return {
    add: await holds("add"),
    edit: await holds("edit"),
    delete: await holds("delete"),
    view: await holds("view"),
    archive: await holds("archive"),
    restore: await holds("restore"),
    viewArchived: await holds("viewArchived"),
    export: await holds("export"),
  };
}

/**
 * A built-in row action as served to a caller: refused (`false`) without
 * the permission, on (`true`) when the table view left it unset.
 *
 * @internal
 */
export function applyPermissionToAction(
  hasPermission: boolean,
  actionConfig: boolean | RowActionConfigSerialized | undefined,
): boolean | RowActionConfigSerialized | undefined {
  if (!hasPermission) {
    return false;
  }
  return typeof actionConfig === "undefined" ? true : actionConfig;
}

/**
 * A built-in row action with the controller's rule, where the table view did
 * not declare its own: rules are registered once per controller (the writing
 * table view's) and enforced on every write, so the UI matches what the
 * server accepts.
 *
 * @internal
 */
export function mergeControllerRule(
  actionConfig: boolean | RowActionConfigSerialized | undefined,
  rule: RowActionRule | undefined,
): boolean | RowActionConfigSerialized | undefined {
  if (!rule || !actionConfig) {
    return actionConfig;
  }
  if (actionConfig === true) {
    return { isEnabled: true, rule };
  }
  if (!actionConfig.rule) {
    return { ...actionConfig, rule };
  }
  return actionConfig;
}

const CONTROLLER_RULED_ACTIONS = [
  "edit",
  "delete",
  "archive",
  "restore",
] as const;

/**
 * What the row actions of a table view are served from.
 *
 * @internal
 */
export interface RowActionsAdaptation {
  /** The row actions as the table view serialized them. */
  rowActions: TableViewRowActionOptionsSerialized | undefined;
  archiveMode: boolean | undefined;
  grants: TableViewGrants;
  /** The custom row actions already filtered for the request. */
  custom: CustomRowActionSerialized[] | undefined;
  /** The rules the data routes enforce (see `controllerRowActionRules`). */
  controllerRules: TableViewRowActionOptions | undefined;
}

/**
 * The row actions served to one request: each disabled when the caller lacks
 * its permission, the archive ones only in archive mode, and controller-wide
 * rules exposed where the table declared none. Details are dropped when edit
 * is offered unconditionally, since edit already shows the row.
 *
 * @internal
 */
export function adaptRowActions({
  rowActions,
  archiveMode,
  grants,
  custom,
  controllerRules,
}: RowActionsAdaptation): TableViewRowActionOptionsSerialized {
  const inArchiveMode = (
    granted: boolean,
    config: boolean | RowActionConfigSerialized | undefined,
  ) => (archiveMode ? applyPermissionToAction(granted, config) : undefined);

  const adapted: TableViewRowActionOptionsSerialized = {
    add: applyPermissionToAction(grants.add, rowActions?.add),
    edit: applyPermissionToAction(grants.edit, rowActions?.edit),
    duplicate: applyPermissionToAction(grants.add, rowActions?.duplicate),
    delete: applyPermissionToAction(grants.delete, rowActions?.delete),
    archive: inArchiveMode(grants.archive, rowActions?.archive),
    restore: inArchiveMode(grants.restore, rowActions?.restore),
    showArchived: archiveMode ? grants.viewArchived : undefined,
    details: applyPermissionToAction(grants.view, rowActions?.details),
    copyLink: applyPermissionToAction(grants.view, rowActions?.copyLink),
    hasSelection: rowActions?.hasSelection,
    custom,
    menuLabel: rowActions?.menuLabel,
  };

  if (controllerRules) {
    for (const actionName of CONTROLLER_RULED_ACTIONS) {
      adapted[actionName] = mergeControllerRule(
        adapted[actionName],
        extractRuleFromConfig(controllerRules, actionName),
      );
    }
  }

  const editHasNoRules =
    adapted.edit === true ||
    (isObject(adapted.edit) &&
      adapted.edit.isEnabled !== false &&
      !adapted.edit.rule);
  if (editHasNoRules) {
    adapted.details = false;
  }
  return adapted;
}

/** What a custom button or row action declares that embeds a block. */
interface DeclaredActionBlocks {
  target?: ActionTarget;
  confirm?: ActionConfirm;
}

/**
 * A custom button or row action as one request is served it: the block its
 * drawer, modal or side panel opens and the block its confirmation draws are
 * filtered for the caller at the table's position (`serveEmbeddedBlock`).
 */
async function serveActionBlocks<
  Served extends {
    target: ActionTargetSerialized;
    confirm?: ActionConfirmSerialized;
  },
>(
  declared: DeclaredActionBlocks | undefined,
  served: Served,
  permissions: Set<string>,
  componentPermissionId: string,
  context: ComponentFilterContext,
): Promise<Served> {
  const target = await serveTargetBlock(
    targetBlock(declared?.target),
    served.target,
    permissions,
    componentPermissionId,
    context,
  );
  const confirm =
    served.confirm &&
    (await serveConfirmBlock(
      confirmBlock(declared?.confirm),
      served.confirm,
      permissions,
      componentPermissionId,
      context,
    ));
  return { ...served, target, ...(confirm && { confirm }) };
}

/**
 * The custom buttons served to one request: those whose permission the caller
 * lacks are stripped, and those whose `availability` refuses the request are
 * disabled with its reason, or stripped when it hides them. The blocks a
 * button opens or its confirmation draws are filtered for the caller.
 *
 * @internal
 */
export async function resolveCustomButtons(
  permissions: Set<string>,
  declaredButtons: CustomButton[] | undefined,
  serializedButtons: CustomButtonSerialized[] | undefined,
  componentPermissionId: string,
  context: ComponentFilterContext,
): Promise<CustomButtonSerialized[] | undefined> {
  if (!declaredButtons || !serializedButtons) {
    return serializedButtons;
  }
  const kept: CustomButtonSerialized[] = [];
  for (const [index, serialized] of serializedButtons.entries()) {
    const declared = declaredButtons[index];
    if (
      !(await holdsPermissionGate(permissions, declared, componentPermissionId))
    ) {
      continue;
    }
    const served = await applyButtonAvailability(
      declared?.availability,
      await serveActionBlocks(
        declared,
        serialized,
        permissions,
        componentPermissionId,
        context,
      ),
      context,
    );
    if (served) kept.push(served);
  }
  return kept;
}

/**
 * The custom row actions served to one request: those whose `permission` the
 * caller lacks are stripped, and the blocks an action opens or its
 * confirmation draws are filtered for the caller, like custom buttons.
 *
 * @internal
 */
export async function resolveCustomRowActions(
  permissions: Set<string>,
  declaredActions: (PermissionGate & DeclaredActionBlocks)[] | undefined,
  serializedActions: CustomRowActionSerialized[] | undefined,
  componentPermissionId: string,
  context: ComponentFilterContext,
): Promise<CustomRowActionSerialized[] | undefined> {
  if (!declaredActions || !serializedActions) return serializedActions;
  const kept: CustomRowActionSerialized[] = [];
  for (const [index, serialized] of serializedActions.entries()) {
    const declared = declaredActions[index];
    if (
      !(await holdsPermissionGate(permissions, declared, componentPermissionId))
    ) {
      continue;
    }
    kept.push(
      await serveActionBlocks(
        declared,
        serialized,
        permissions,
        componentPermissionId,
        context,
      ),
    );
  }
  return kept;
}
