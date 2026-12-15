import type {
  BlockOptionSchema,
  BlockTypeDescriptor,
} from "@antelopejs/interface-dms/base/block-types";
import {
  Matrix,
  type MatrixColumn,
  type MatrixOptions,
} from "@antelopejs/interface-dms/base/matrix";
import { MatrixSchema } from "@antelopejs/interface-dms/base/matrix-schema";
import { z } from "zod";
import { allowedKeysError } from "../validation";
import type { ControllerBlock } from "./controller-blocks";
import { checkFixture, dataUrl, fixtureKeyOf } from "./fixtures";
import type { FixtureScope } from "./fixtures";
import type { JsonObject, MockupNode } from "./model";
import { jsonObjectSchema, zodIssues } from "./model";
import {
  buildColumn,
  COLUMN_DISPLAY_OPTION,
  COLUMN_TYPE_OPTIONS,
  columnSchema,
} from "./table-columns";
import { rowsOf, type TableRows } from "./table-rows";
import { strictTabsSchema } from "./table-options";
import { unknownKeyWarnings } from "./unknown-keys";
import { userText } from "./warning-text";

export const MATRIX_TYPE = "Matrix";

const MATRIX_PICKED = {
  rowIdKey: true,
  labelKey: true,
  capabilities: true,
  pageSize: true,
  defaultSort: true,
  realtimeTopic: true,
  saveMode: true,
  review: true,
  undoSeconds: true,
  conflicts: true,
} as const;

const SAVE_SUFFIX = "/save";

/** A column of a mockup grid: a table's column, editable unless it says otherwise. */
const matrixColumnSchema = columnSchema.extend({
  editable: z.boolean().optional(),
});

/** `Matrix` options as a spec writes them. */
const matrixSourceSchema = MatrixSchema.pick(MATRIX_PICKED)
  .extend({
    fetchUrl: z.string(),
    saveUrl: z.string().optional(),
    columns: z.record(z.string(), matrixColumnSchema),
    tabs: strictTabsSchema.optional(),
  })
  .strict();

type MatrixSource = z.infer<typeof matrixSourceSchema>;

/** What the rows route does itself: it reads every parameter of the list query. */
const ROWS_CAPABILITIES = {
  search: true,
  sort: true,
  paginate: true,
  filter: true,
};

/** Where the grid sends its changes: the save route of the fixture `saveUrl` names, which keeps nothing. */
function savingTo(
  source: MatrixSource,
  pointer: string,
  scope: FixtureScope,
): string | undefined {
  const at = `${pointer}/saveUrl`;
  if (source.saveUrl === undefined) return undefined;
  const key = fixtureKeyOf(source.saveUrl);
  if (key === undefined) {
    scope.issues.push({
      path: at,
      message: 'a mockup grid saves to "fixture:<key>"',
      ...userText(
        "The grid saves to no fixture",
        "Set saveUrl to a fixture key, or leave it out",
      ),
    });
    return undefined;
  }
  if (!checkFixture(scope, key, at)) return undefined;
  return `${dataUrl(scope, key, "rows")}${SAVE_SUFFIX}`;
}

function buildColumns(
  source: MatrixSource,
  pointer: string,
  scope: FixtureScope,
): MatrixOptions["columns"] | undefined {
  const columns: MatrixOptions["columns"] = {};
  for (const [key, column] of Object.entries(source.columns)) {
    const built = buildColumn(column, key, `${pointer}/columns/${key}`, scope);
    if (built.ok) {
      const matrixColumn: MatrixColumn = {
        ...built.column,
        ...(column.editable !== undefined && { editable: column.editable }),
      };
      columns[key] = matrixColumn;
    } else scope.issues.push(...built.issues);
  }
  return Object.keys(columns).length === Object.keys(source.columns).length
    ? columns
    : undefined;
}

function buildMatrix(
  source: MatrixSource,
  rows: TableRows,
  pointer: string,
  scope: FixtureScope,
): JsonObject | undefined {
  const columns = buildColumns(source, pointer, scope);
  const saveUrl = savingTo(source, pointer, scope);
  if (!columns || (source.saveUrl !== undefined && saveUrl === undefined)) {
    return undefined;
  }
  try {
    const built = Matrix({
      ...source,
      fetchUrl: rows.url,
      saveUrl,
      capabilities: source.capabilities ?? ROWS_CAPABILITIES,
      columns,
    }).serializeSync();
    const options = jsonObjectSchema.safeParse(
      JSON.parse(JSON.stringify(built.options)),
    );
    return options.success ? options.data : undefined;
  } catch (error) {
    scope.issues.push({
      path: pointer,
      message: error instanceof Error ? error.message : String(error),
      ...userText("The grid cannot be built", "Check the grid's options"),
    });
    return undefined;
  }
}

/**
 * `Matrix` over a fixture's rows, built by the real factory: its location, its
 * column array and its form components, as the dashboard reads them. A grid
 * that does not build is emitted with its options as written.
 */
export const matrix: ControllerBlock = {
  options: (descriptor: BlockTypeDescriptor) => ({
    ...Object.fromEntries(
      Object.entries(descriptor.config).filter(([key]) =>
        Object.hasOwn(MATRIX_PICKED, key),
      ),
    ),
    fetchUrl: {
      type: "string",
      description: '"fixture:<key>" naming an array of row objects.',
    },
    saveUrl: {
      type: "string",
      optional: true,
      description:
        '"fixture:<key>" naming the fixture the changes are sent to, which keeps nothing. Without it the grid is read-only.',
    },
    columns: {
      type: "record",
      description:
        "The columns, keyed by row field. editable: false shuts a column to edits.",
      values: {
        type: "object",
        properties: {
          name: { type: "string", optional: true },
          type: {
            type: "string",
            description: 'A data type id: "string", "number", "date"...',
          },
          editable: { type: "boolean", optional: true },
          order: { type: "number", optional: true },
          display: COLUMN_DISPLAY_OPTION,
          typeOptions: COLUMN_TYPE_OPTIONS,
        },
      },
    } satisfies BlockOptionSchema,
  }),
  compile(node: MockupNode, pointer, scope) {
    const optionsAt = `${pointer}/options`;
    const written = node.options ?? {};
    const rows = rowsOf(node, optionsAt, scope);
    const parsed = matrixSourceSchema.safeParse(written, {
      error: allowedKeysError,
    });
    if (parsed.success) {
      scope.warnings.push(
        ...unknownKeyWarnings(
          MATRIX_TYPE,
          written,
          matrixSourceSchema,
          optionsAt,
        ),
      );
    } else scope.issues.push(...zodIssues(optionsAt, parsed.error));
    const options =
      rows && parsed.success
        ? buildMatrix(parsed.data, rows, optionsAt, scope)
        : undefined;
    return { ...node, options: options ?? written };
  },
};
