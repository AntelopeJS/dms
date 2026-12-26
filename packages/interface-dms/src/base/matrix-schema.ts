import { z } from "zod";
import {
  type BlockOptionsFor,
  opaqueOption,
  RegisterBlockType,
  requiredOpaqueOption,
  ui,
} from "./block-registry";
import { MATRIX_COMPONENT_NAME, MATRIX_ICON } from "./internal/matrix";
import { MATRIX_SAMPLE } from "./internal/matrix-sample";
import type { MatrixOptions } from "./matrix";
import {
  DEFAULT_ROW_ID_FIELD,
  MAX_TABLE_PAGE_SIZE,
} from "./table-view/options";

/** The options `Matrix` accepts. */
export const MatrixSchema = z.object({
  fetchUrl: ui(
    z
      .string()
      .describe("Route listing the rows, as a table over a route does."),
    { label: "List route", group: "data", widget: "url" },
  ),
  saveUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Route receiving the changed cells. Without it the grid is read-only.",
      ),
    { label: "Save route", group: "data", widget: "url" },
  ),
  columns: ui(
    requiredOpaqueOption<MatrixOptions["columns"]>().describe(
      "The columns, each under the name of the row field it shows. The user can edit a column unless it sets `editable: false`.",
    ),
    { label: "Columns", group: "content", widget: "json", initial: {} },
  ),
  rowIdKey: ui(
    z
      .string()
      .default(DEFAULT_ROW_ID_FIELD)
      .describe(
        "The field whose value names the row of a changed cell to the save route. Defaults to `_id`.",
      ),
    { label: "Row id field", group: "advanced" },
  ),
  labelKey: ui(
    z
      .string()
      .optional()
      .describe("The column that names a row in the titles of its windows."),
    { label: "Label field", group: "content" },
  ),
  capabilities: ui(
    z
      .object({
        search: z.boolean().optional(),
        sort: z.boolean().optional(),
        paginate: z.boolean().optional(),
        filter: z.boolean().optional(),
      })
      .optional()
      .describe(
        "What the list route handles itself. The browser does the rest.",
      ),
    { label: "List route handles", group: "data", widget: "json" },
  ),
  pageSize: ui(
    z
      .number()
      .int()
      .min(1)
      .max(MAX_TABLE_PAGE_SIZE)
      .optional()
      .describe(
        "Rows shown per page until the user picks another number, from 1 to 50. Defaults to 10.",
      ),
    {
      label: "Rows per page",
      group: "appearance",
      widget: "number",
      min: 1,
      max: MAX_TABLE_PAGE_SIZE,
    },
  ),
  tabs: ui(
    opaqueOption<MatrixOptions["tabs"]>()
      .optional()
      .describe(
        "Tabs above the grid: each filters the rows on one column or opens another page.",
      ),
    { label: "Tabs", group: "features", widget: "json" },
  ),
  defaultSort: ui(
    z
      .object({
        field: z.string(),
        desc: z
          .boolean()
          .optional()
          .describe("Largest or newest first; the reverse when left out."),
      })
      .optional()
      .describe("How the rows are sorted until the user picks another sort."),
    { label: "Default sort", group: "data", widget: "json" },
  ),
  realtimeTopic: ui(
    z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe("Topics whose events make the grid read its rows again."),
    { label: "Realtime topics", group: "data", advanced: true },
  ),
  rowActions: ui(
    opaqueOption<MatrixOptions["rowActions"]>()
      .optional()
      .describe(
        "Actions a module adds to the rows. A matrix has no built-in one.",
      ),
    { label: "Row actions", hidden: true },
  ),
  saveMode: ui(
    z
      .enum(["immediate", "staged"])
      .optional()
      .describe(
        "When a changed cell is saved: at once (the default), or with the others when the user saves.",
      ),
    {
      label: "Save",
      group: "behavior",
      widget: "segmented",
      valueLabels: { immediate: "At once", staged: "When the user saves" },
    },
  ),
  review: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Lists the changes for the user to check before they are saved.",
      ),
    { label: "Review changes", group: "behavior", widget: "switch" },
  ),
  undoSeconds: ui(
    z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("Seconds the user can undo a saved change for."),
    {
      label: "Undo for (seconds)",
      group: "behavior",
      widget: "number",
      min: 0,
    },
  ),
  conflicts: ui(
    z
      .enum(["overwrite", "detect"])
      .optional()
      .describe(
        "When someone else changed the cell meanwhile: write over it (the default), or let the save route report it so the user chooses.",
      ),
    {
      label: "Conflicts",
      group: "behavior",
      widget: "segmented",
      valueLabels: { overwrite: "Overwrite", detect: "Detect" },
    },
  ),
}) satisfies BlockOptionsFor<MatrixOptions>;

RegisterBlockType({
  type: "Matrix",
  componentName: MATRIX_COMPONENT_NAME,
  schema: MatrixSchema,
  meta: {
    name: "Matrix",
    icon: MATRIX_ICON,
    description:
      "An editable grid over a module's own routes: records, quantities by size and store, a weekly roster.",
    group: "data",
    level: "organism",
    madeOf: ["TableView", "input", "button"],
  },
  sample: MATRIX_SAMPLE,
});
