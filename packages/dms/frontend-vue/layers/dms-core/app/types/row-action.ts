import type { AnyFieldRule, FieldRule } from "./row-action-operators";
import type { ActionConfirm } from "./confirm-dialog";
import type { DataTypeFormatter } from "../composables/data-types/useDataType";

type RowRecord = NonNullable<Parameters<DataTypeFormatter>[3]>;

export type FieldEqualsRule<T extends RowRecord = RowRecord> = FieldRule<
  T,
  "equals"
>;

export type FieldNotEqualsRule<T extends RowRecord = RowRecord> = FieldRule<
  T,
  "notEquals"
>;

export type FieldInRule<T extends RowRecord = RowRecord> = FieldRule<T, "in">;

export type FieldNotInRule<T extends RowRecord = RowRecord> = FieldRule<
  T,
  "notIn"
>;

export type AndRule<T extends RowRecord = RowRecord> = {
  and: RowActionRule<T>[];
};

export type OrRule<T extends RowRecord = RowRecord> = {
  or: RowActionRule<T>[];
};

export type NotRule<T extends RowRecord = RowRecord> = {
  not: RowActionRule<T>;
};

export type LogicalRule<T extends RowRecord = RowRecord> =
  AndRule<T> | OrRule<T> | NotRule<T>;

export type RowActionRule<T extends RowRecord = RowRecord> =
  AnyFieldRule<T> | LogicalRule<T>;

export interface RowActionConfig<T extends RowRecord = RowRecord> {
  isEnabled?: boolean;
  /** An icon on the row (`true`) or an entry of its ⋯ menu (`false`). Unset: `details` and `edit` are icons, every other built-in action is in the menu. */
  isVisible?: boolean;
  rule?: RowActionRule<T>;
  /** Shown on a row `rule` keeps the action off, which then stays disabled (`$`: i18n key). */
  disabledReason?: string;
  /** Label in place of the built-in one (`$`: i18n key). */
  label?: string;
  /** Icon in place of the built-in one. */
  icon?: string;
  /** Asked before the action runs: a fixed dialog, or `{ from }`. */
  confirm?: ActionConfirm;
  /**
   * Delete, archive, restore: toast once the action succeeded, receiving
   * `{ count }` (`$`: i18n key).
   */
  successMessage?: string;
  /** Add: drawn in the page header instead of the toolbar. */
  placement?: "toolbar" | "header";
}
