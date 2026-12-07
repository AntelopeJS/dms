import { z } from "zod";
import { Action, ComponentBuilder } from "../component";
import { HasPermission } from "../permissions";
import type { BlockConflictMode, BlockSaveMode } from "./block-save";
import { MATRIX_COMPONENT_NAME, MATRIX_ICON } from "./internal/matrix";
import "./matrix-schema";
import type { MatrixSaveRequest } from "./matrix-types";
import { LIST_ACTION } from "./table-view/internal/auth";
import { configureSourceTable } from "./table-view/internal/source-table";
import type { TableViewOptionsSerialized } from "./table-view/options";
import type {
  TableViewSourceColumn,
  TableViewSourceOptions,
} from "./table-view/source";

const MATRIX_EDIT_ACTION = "edit";

/** A column of a `Matrix`: a source table's column, editable unless it says otherwise. */
export interface MatrixColumn extends TableViewSourceColumn {
  /** `false` makes the column read-only. Absent, the user can edit its cells. */
  editable?: boolean;
}

/**
 * The options `Matrix` takes: the list options of a source table that a grid
 * over a module's own routes uses, and the options of its save.
 */
export interface MatrixOptions extends Pick<
  TableViewSourceOptions,
  | "fetchUrl"
  | "rowIdKey"
  | "labelKey"
  | "capabilities"
  | "pageSize"
  | "tabs"
  | "defaultSort"
  | "realtimeTopic"
  | "rowActions"
> {
  /** The columns, keyed by row field, in their declared `order`. The `type` of a column is a DMS DataType. */
  columns: Record<string, MatrixColumn>;
  /**
   * Route receiving the changed cells, as a `MatrixSaveRequest`, and
   * answering a `MatrixSaveResponse`. Without it the grid is read-only. A
   * caller without the block's `edit` action is served no `saveUrl`.
   */
  saveUrl?: string;
  /** When changes reach `saveUrl`: at once (`immediate`, the default) or when the user saves (`staged`). */
  saveMode?: BlockSaveMode;
  /** In `staged` mode, the user reviews the list of changes before they are saved. */
  review?: boolean;
  /** Seconds the user can undo a saved change for. */
  undoSeconds?: number;
  /** `detect` makes each change carry the value it replaces, and `saveUrl` can answer a conflict. `overwrite` is the default. */
  conflicts?: BlockConflictMode;
}

/** What a `Matrix` serves to the dashboard: a source table's options and its save options. */
export interface MatrixOptionsSerialized extends TableViewOptionsSerialized {
  /** The save route. Absent for a caller without the block's `edit` action. */
  saveUrl?: string;
  /** When changes reach `saveUrl`. Absent when the block did not set it. */
  saveMode?: BlockSaveMode;
  /** In `staged` mode, whether the user reviews the changes before saving. */
  review?: boolean;
  /** Seconds the user can undo a saved change for. */
  undoSeconds?: number;
  /** How the block treats a value that moved since it was read. */
  conflicts?: BlockConflictMode;
}

/**
 * Parses the body a `Matrix` posts to its `saveUrl`. A save route parses its
 * body with it and answers a 400 when the parse fails.
 */
export const MatrixSaveRequestSchema = z.object({
  changes: z.array(
    z.object({
      rowId: z.string(),
      columnId: z.string(),
      value: z.json(),
      previous: z.json(),
    }),
  ),
  force: z.boolean().optional(),
  overwrite: z.boolean().optional(),
  conflicts: z.enum(["overwrite", "detect"]).optional(),
}) satisfies z.ZodType<MatrixSaveRequest>;

/** The builder of a `Matrix`. */
export class MatrixBuilder extends ComponentBuilder<MatrixOptionsSerialized> {
  /**
   * The action that lets a caller edit the grid. A module guards its save
   * route with it: `@AuthUserWithPermission(MyPage.grid.editAction)`.
   */
  readonly editAction = new Action(
    MATRIX_EDIT_ACTION,
    {
      title: "$dms.matrix.action_edit",
      icon: "i-ph-pencil-simple",
      dependencies: [LIST_ACTION],
    },
    this,
  );

  constructor() {
    super(MATRIX_COMPONENT_NAME);
    this._actions[MATRIX_EDIT_ACTION] = this.editAction;
  }
}

/**
 * An editable grid over a module's own routes.
 *
 * Use a Matrix where a module screen would otherwise build its own grid of
 * inputs, such as records, quantities by size and store, or a weekly roster.
 * The rows come from `fetchUrl` as they do for `TableView.fromSource`, with
 * the same list query and toolbar. A changed cell goes to `saveUrl`. Only a
 * caller holding the block's `edit` action is served `saveUrl`, and the
 * route guards itself with `editAction`.
 *
 * @example
 * ```typescript
 * Matrix({
 *   fetchUrl: "/api/stock",
 *   saveUrl: "/api/stock/save",
 *   rowIdKey: "id",
 *   labelKey: "store",
 *   columns: {
 *     store: { name: "Store", type: new DefaultDataTypes.StringType(), editable: false },
 *     size40: { name: "40", type: new DefaultDataTypes.NumberType({ min: 0, step: 1 }) },
 *   },
 * })
 * ```
 *
 * @docsApi
 */
export function Matrix(options: MatrixOptions): MatrixBuilder {
  return configureSourceTable(new MatrixBuilder(), options, {
    where: `Matrix(${options.fetchUrl})`,
    meta: { name: "Matrix", icon: MATRIX_ICON },
    columnFields: (column) => ({ editable: column.editable !== false }),
    served: (source) => ({
      ...source,
      ...(options.saveUrl !== undefined && { saveUrl: options.saveUrl }),
      ...(options.saveMode !== undefined && { saveMode: options.saveMode }),
      ...(options.review !== undefined && { review: options.review }),
      ...(options.undoSeconds !== undefined && {
        undoSeconds: options.undoSeconds,
      }),
      ...(options.conflicts !== undefined && { conflicts: options.conflicts }),
    }),
    filter: async (permissions, served, permissionId) => {
      const mayEdit = await HasPermission(
        permissions,
        `${permissionId}.${MATRIX_EDIT_ACTION}`,
      );
      if (mayEdit) return served;
      const { saveUrl: _withheld, ...readOnly } = served;
      return readOnly;
    },
  });
}
