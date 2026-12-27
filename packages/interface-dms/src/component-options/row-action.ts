import type { ButtonPlacement } from "./button";
import type { ActionConfirm, ActionConfirmSerialized } from "./confirm-dialog";

type FieldComparatorSingle = <T>(fieldValue: T, ruleValue: T) => boolean;
type FieldComparatorArray = <T>(fieldValue: T, ruleValue: T[]) => boolean;

interface FieldOperatorDefSingle {
  isArray: false;
  compare: FieldComparatorSingle;
}

interface FieldOperatorDefArray {
  isArray: true;
  compare: FieldComparatorArray;
}

type FieldOperatorDef = FieldOperatorDefSingle | FieldOperatorDefArray;

/**
 * The comparisons a {@link FieldRule} can make, by the key it writes them
 * under. Values are compared with `===`: a text never equals a number, and a
 * field the row lacks passes `notEquals` and `notIn`. `isArray` tells the
 * operators that compare with a list of values.
 */
export const FIELD_OPERATORS = {
  equals: {
    isArray: false,
    compare: <T>(fieldValue: T, ruleValue: T) => fieldValue === ruleValue,
  },
  notEquals: {
    isArray: false,
    compare: <T>(fieldValue: T, ruleValue: T) => fieldValue !== ruleValue,
  },
  in: {
    isArray: true,
    compare: <T>(fieldValue: T, ruleValue: T[]) =>
      ruleValue.includes(fieldValue),
  },
  notIn: {
    isArray: true,
    compare: <T>(fieldValue: T, ruleValue: T[]) =>
      !ruleValue.includes(fieldValue),
  },
} as const satisfies Record<string, FieldOperatorDef>;

export type FieldOperatorKey = keyof typeof FIELD_OPERATORS;

type IsArrayOperator<Op extends FieldOperatorKey> =
  (typeof FIELD_OPERATORS)[Op]["isArray"];

/**
 * A rule comparing one field of the row a table view serves. A getter's
 * field holds what it resolved to, so a rule on a getter answering a promise
 * compares the awaited value.
 */
export type FieldRule<T extends object, Op extends FieldOperatorKey> = {
  [K in keyof T]: { field: K } & Record<
    Op,
    IsArrayOperator<Op> extends true ? Awaited<T[K]>[] : Awaited<T[K]>
  >;
}[keyof T];

/** A {@link FieldRule} on any field, with any one of the operators. */
export type AnyFieldRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published row generic permits arbitrary application fields; the caller's T owns their value types.
  T extends object = Record<string, unknown>,
> = {
  [Op in FieldOperatorKey]: FieldRule<T, Op>;
}[FieldOperatorKey];

/** Accepts a row every rule of the list accepts. */
export type AndRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> = {
  and: RowActionRule<T>[];
};

/** Accepts a row at least one rule of the list accepts. */
export type OrRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> = {
  or: RowActionRule<T>[];
};

/** Accepts a row the rule refuses. */
export type NotRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> = {
  not: RowActionRule<T>;
};

export type LogicalRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> = AndRule<T> | OrRule<T> | NotRule<T>;

/**
 * A condition on the fields of a row: one comparison, or several combined with
 * `and`, `or` and `not`. A row action runs only on the rows its rule accepts.
 */
export type RowActionRule<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> = AnyFieldRule<T> | LogicalRule<T>;

/** A built-in row action of a table view, configured. */
export interface RowActionConfig<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default for rows whose fields the application owns; narrowing it changes the generic contract.
  T extends object = Record<string, unknown>,
> {
  /** `false` turns the action off; an action configured without it is on. */
  isEnabled?: boolean;
  /**
   * Whether the action is an icon on the row (`true`) or an entry of its ⋯
   * menu (`false`). Unset, `details` and `edit` are icons and every other
   * built-in action is in the menu.
   */
  isVisible?: boolean;
  /**
   * The rows the action is offered on; every row without it. The edit, delete,
   * archive and restore routes check it again on each row.
   */
  rule?: RowActionRule<T>;
  /**
   * Why `rule` keeps the action off a row (`$`: i18n key, receiving the row's
   * fields as parameters). With it a table row keeps the action, disabled,
   * and shows this text; without it the row hides the action.
   */
  disabledReason?: string;
  /** Label in place of the built-in one ("Change roles"). `$`: i18n key. */
  label?: string;
  /** Icon in place of the built-in one. */
  icon?: string;
  /**
   * Asked before the action runs: a fixed dialog, or `{ from }`, a URL
   * (`{{row.id}}` and the row's `{{row.field}}` filled in) answering the
   * dialog the server words for that row — what it takes with it, or why it cannot go.
   * Delete and archive ask a generic confirmation without it. On several rows,
   * a URL that names a row field gives way to the generic one, and a URL that
   * names none receives their ids as `?ids=a&ids=b`.
   */
  confirm?: ActionConfirm;
}

/** A built-in row action as it reaches the client. */
export interface RowActionConfigSerialized extends Omit<
  RowActionConfig,
  "confirm"
> {
  /** Its fields and its component are serialized. */
  confirm?: ActionConfirmSerialized;
  /** Set for delete, archive and restore only. */
  successMessage?: string;
  /** Set for the add action only. */
  placement?: ButtonPlacement;
}
