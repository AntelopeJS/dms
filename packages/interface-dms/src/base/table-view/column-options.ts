import type { Component } from "../../component";
import type { ColumnDisplay } from "./column-display";
import type { DataType } from "../data-types";
import type { FieldCondition } from "../form-types";
import type { DefaultValue, ReadonlyBehavior } from "../types";

export interface ColumnGroupConfig {
  label: string;
  description?: string;
  orientation?: "horizontal" | "vertical";
  order?: number;
}

export interface ColumnOptions {
  name: string;
  description?: string;
  type: DataType;
  order?: number;
  isVisible?: boolean;
  defaultValue?: DefaultValue;
  readonlyBehavior?: ReadonlyBehavior;
  /**
   * A create form leaves out a read-only column that holds nothing yet (a
   * value the server sets): `true` shows it empty all the same. To leave it
   * out whatever it holds, use `readonlyBehavior: { new: "hidden" }`.
   */
  showEmptyOnCreate?: boolean;
  validate?: boolean;
  filterable?: boolean;
  inputComponent?: Component;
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
   * on the row as it will be stored.
   * @example visibleWhen: { field: "stage", in: ["lost"] }
   * @example visibleWhen: { any: [{ field: "amount", atLeast: 100000 }, { field: "owner", empty: true }] }
   */
  visibleWhen?: FieldCondition;
  /**
   * The column's form field is read-only while the condition holds on the
   * other columns; the data routes ignore the value sent for it then.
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
