import type { Component } from "../../component";
import type { ColumnDisplay } from "./column-display";
import type { DataType } from "../data-types";
import type { FieldCondition } from "../form-types";
import type { DefaultValue, ReadonlyBehavior } from "../types";

/**
 * How the generated forms draw the group of fields {@link ColumnGroup}
 * declares.
 */
export interface ColumnGroupConfig {
  /** Heading of the group. `$`-prefixed: an i18n key. */
  label: string;
  /** Text under the heading. `$`-prefixed: an i18n key. */
  description?: string;
  /** How the fields of the group are laid out, `horizontal` by default. */
  orientation?: "horizontal" | "vertical";
  /**
   * The groups giving an order trade places among themselves, lowest first. A
   * group without one, or a field outside every group, keeps its place.
   */
  order?: number;
}

/** What {@link Column} declares about one column of a table view. */
export interface ColumnOptions {
  /**
   * Header of the column, and label of its field in the generated forms.
   * `$`-prefixed: an i18n key.
   */
  name: string;
  /**
   * Help text under the field's label in the generated forms. `$`-prefixed: an
   * i18n key. A read-only form leaves it out, and so does a field in a `group`.
   */
  description?: string;
  /**
   * Decides how the value is drawn, typed in, filtered and validated. A type
   * without an input is left out of every form, unless `inputComponent` is set.
   */
  type: DataType;
  /**
   * Place among the columns and in the forms, lowest first. Without it a column
   * counts as `0`, and columns of the same order keep the order they are
   * declared in.
   */
  order?: number;
  /**
   * `false` hides the column until the user picks it in the column menu. Its
   * field stays in the forms.
   */
  isVisible?: boolean;
  /** Value the field starts with; the one of a record a form loads replaces it. */
  defaultValue?: DefaultValue;
  /**
   * What a form does with the field, for every form or per form (`new`, `edit`,
   * `view`). `hidden` leaves the field out where it is read-only. `disabled`
   * locks it even where it can be written. By default a read-only field shows
   * locked.
   *
   * A field is read-only in a form when its `@Access` is `ReadOnly` for the
   * action the form runs: `new`, `edit`, or `get` for the view form.
   */
  readonlyBehavior?: ReadonlyBehavior;
  /**
   * A create form leaves out a read-only column that holds nothing yet (a
   * value the server sets): `true` shows it empty all the same. To leave it
   * out whatever it holds, use `readonlyBehavior: { new: "hidden" }`.
   */
  showEmptyOnCreate?: boolean;
  /**
   * By default the write routes refuse a value the validation of `type`
   * refuses. `false` turns that check off for the column.
   */
  validate?: boolean;
  /**
   * `true` lets the user filter the table on the column, with the filter of
   * `type`. A quick filter or a view that filters on the column requires it.
   */
  filterable?: boolean;
  /** Draws the field in the forms, in place of the input of `type`. */
  inputComponent?: Component;
  /**
   * Id of the {@link ColumnGroup} the field joins in the forms. The group takes
   * the place of its first column. An id no `@ColumnGroup` declares still
   * groups the fields, with the id as heading.
   */
  group?: string;
  /** Wrap grid cell content without a line limit. Omit to keep single-line clipping. */
  cellWrap?: boolean;
  /**
   * Default width of the grid column, in px (150 when omitted). The grid
   * spreads any room left between its columns in proportion.
   */
  size?: number;
  /**
   * How table cells (and expanded-row fields) draw the value: a registered
   * {@link ColumnDisplay} and its typed options. The column keeps `type` for
   * its forms, filters, validation and exports. The frontend formatter also
   * receives the row, so a display can compose sibling fields.
   * @example new DefaultDisplays.IdentityDisplay({ subtitleField: "email" })
   */
  display?: ColumnDisplay<object>;
  /**
   * The column's form field shows only while the condition holds on the
   * other columns, as each form opens and as it is filled in. The data
   * routes hold to it too: a hidden field is not mandatory (`@Mandatory`
   * applies while it shows), the value sent for it is ignored, and an edit
   * that hides it clears the value it stored. An edit reads the condition
   * on the row as it will be stored. A malformed condition, or one that names
   * an unknown column or its own at any depth, throws at registration.
   * @example visibleWhen: { field: "stage", in: ["lost"] }
   * @example visibleWhen: { any: [{ field: "amount", atLeast: 100000 }, { field: "owner", empty: true }] }
   */
  visibleWhen?: FieldCondition;
  /**
   * The column's form field is read-only while the condition holds on the
   * other columns; the data routes ignore the value sent for it then. Checked
   * at registration as `visibleWhen` is.
   * @example disabledWhen: { field: "stage", in: ["won", "lost"] }
   */
  disabledWhen?: FieldCondition;
  /**
   * `false` keeps the column's values from every AI agent, in every
   * workspace: the DMS's MCP data tools mark the column `redacted`, leave its
   * values out of every row they answer or load, and refuse a filter or a
   * sort on it and a search of its table. The table itself shows it as usual.
   * It hides this one column. To hide a field in every table view over its
   * model, declare it `@Field(type, { hiddenFromAi: true })` in
   * `@antelopejs/interface-database-decorators`: a column that reads such a
   * field, directly, through `@Joined` or through `@Foreign`, including a
   * relation whose related row carries a `@Joined` field of the target's
   * data controller that reads one, serializes `ai: false` with no option
   * set. A computed field is opaque, so a column over one sets `ai: false`
   * itself, as does a column of `TableView.fromSource`, which has no model.
   */
  ai?: boolean;
}
