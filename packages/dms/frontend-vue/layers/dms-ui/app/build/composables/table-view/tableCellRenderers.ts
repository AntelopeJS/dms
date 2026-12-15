import type { Component, InjectionKey } from "vue";

/**
 * What a block around a table view draws in the cells of its columns, by
 * column id. The table draws it where it draws the cells of that column, in
 * place of the DataType's formatting; the component takes the cell's `table`,
 * `row` and `column` of TanStack.
 *
 * @internal
 */
export const TABLE_CELL_RENDERERS: InjectionKey<
  () => Record<string, Component>
> = Symbol("dms-table-cell-renderers");
