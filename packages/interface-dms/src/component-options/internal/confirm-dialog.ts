import type { Component } from "../../component";
import type {
  ActionConfirm,
  ActionConfirmSerialized,
  ConfirmDialogFrom,
} from "../confirm-dialog";
import { serializeConfirmDialog } from "../confirm-dialog";

/**
 * Whether a confirmation is worded by the server (`{ from }`).
 *
 * @internal
 */
export function isConfirmFrom(
  confirm: ActionConfirm | ActionConfirmSerialized,
): confirm is ConfirmDialogFrom {
  return "from" in confirm;
}

/**
 * An action's confirmation as its options carry it.
 *
 * @internal
 */
export function serializeActionConfirm(
  confirm: ActionConfirm | undefined,
): ActionConfirmSerialized | undefined {
  if (!confirm) return undefined;
  return isConfirmFrom(confirm) ? confirm : serializeConfirmDialog(confirm);
}

/**
 * The block a confirmation's dialog draws (`component`).
 *
 * @internal
 */
export function confirmBlock(
  confirm: ActionConfirm | undefined,
): Component | undefined {
  return confirm && !isConfirmFrom(confirm) ? confirm.component : undefined;
}
