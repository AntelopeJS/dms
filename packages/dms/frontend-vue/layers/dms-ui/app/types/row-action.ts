import type { ActionTarget } from "../composables/table-view/types/action-target";
import type { RowActionRule } from "#dms-core/app/types/row-action";
import type { ActionConfirm } from "#dms-core/app/types/confirm-dialog";

/** A bulk custom action offered after "Select all N matching" too. */
export interface CustomRowActionBulkOptions {
  allMatching?: true;
}

/**
 * A custom row action on the selection bar (backend `bulk`): for the
 * selected rows, or with `allMatching` every row the filters match.
 */
export type CustomRowActionBulk = true | CustomRowActionBulkOptions;

export interface CustomRowAction {
  /** Names the action for a card or display that places it itself. */
  id?: string;
  label: string;
  icon?: string;
  target: ActionTarget;
  /** Asked before the target runs: a fixed dialog, or `{ from }`. */
  confirm?: ActionConfirm;
  rule?: RowActionRule;
  /** Shown on a row `rule` keeps the action off, which then stays disabled (`$`: i18n key). */
  disabledReason?: string;
  /** An icon on the row (`true`) or an entry of its ⋯ menu (`false`). Unset: a `download` target is an icon, every other target is in the menu (the backend serializes `isVisible`). */
  isVisible?: boolean;
  /**
   * Preferred row-click target when its rule accepts the row: a double-click,
   * or a single click on a table with `rowClick: "single"` (none with
   * `rowClick: "none"`).
   */
  isDefault?: boolean;
  /** Color of the inline button or menu entry. */
  color?: ColorValue;
  /** Variant of the action when drawn on the row (see `isVisible`); `ghost` by default. */
  variant?: "solid" | "outline" | "soft" | "ghost" | "link";
  /** The action drawn on the row (see `isVisible`) shows its label next to its icon. */
  showLabel?: boolean;
  /** Offered on the selection bar too. */
  bulk?: CustomRowActionBulk;
  /** The drawer, modal or side panel it opens is reflected in the URL (`?record=`). */
  deepLink?: boolean;
}
