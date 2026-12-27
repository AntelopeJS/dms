/** Stable built-in input adapters. @packageDocumentation */
import type { ComponentInfoSerialized } from "../../../component";
import { FormComponents } from "../../form-schema";
import {
  type ColumnReference,
  ITEMS_FROM_KEY,
  withColumnReference,
} from "../../internal/column-references";

/** How a `SelectType` shows its options: see `SELECT_DISPLAYS`. */
export type SelectDisplay =
  (typeof import("../default-types").SELECT_DISPLAYS)[number];

/** How a `BooleanType` shows its value: see `BOOLEAN_DISPLAYS`. */
export type BooleanDisplay =
  (typeof import("../default-types").BOOLEAN_DISPLAYS)[number];

/** The displays that pick one option: a `multiple` select shows cards instead. */
export const SINGLE_PICK_DISPLAYS = new Set<SelectDisplay>([
  "segmented",
  "radio",
]);

type SelectInputOptions = FormComponents.SelectOptions &
  Pick<FormComponents.ChoiceCardsOptions, "columns"> & {
    itemsFrom?: ColumnReference;
  };

function choiceCardsOptions({
  items,
  multiple,
  columns,
  itemsFrom,
}: SelectInputOptions): FormComponents.ChoiceCardsOptions {
  const options: FormComponents.ChoiceCardsOptions = { items, multiple };
  if (columns !== undefined) options.columns = columns;
  return withColumnReference(options, ITEMS_FROM_KEY, itemsFrom);
}

/** The input of each select display, given the options that input reads. */
export const SELECT_INPUTS: Record<
  SelectDisplay,
  (options: SelectInputOptions) => ComponentInfoSerialized
> = {
  dropdown: ({ columns: _columns, ...options }) =>
    FormComponents.InputSelect(options),
  cards: (options) =>
    FormComponents.InputChoiceCards(choiceCardsOptions(options)),
  segmented: ({ items, itemsFrom }) =>
    FormComponents.InputSegmentedSelect(
      withColumnReference({ items }, ITEMS_FROM_KEY, itemsFrom),
    ),
  radio: ({ items, itemsFrom }) =>
    FormComponents.InputRadioGroup(
      withColumnReference({ items }, ITEMS_FROM_KEY, itemsFrom),
    ),
};

type BooleanInputOptions = FormComponents.BooleanCardOptions;

/** The input of each boolean display. Only `card` keeps the `icon`. */
export const BOOLEAN_INPUTS: Record<
  BooleanDisplay,
  (options: BooleanInputOptions) => ComponentInfoSerialized
> = {
  switch: ({ label, description }) =>
    FormComponents.InputSwitch({ label, description }),
  checkbox: ({ label, description }) =>
    FormComponents.InputCheckbox({ label, description }),
  card: (options) => FormComponents.InputBooleanCard(options),
};
