import type { BlockOptionSchema } from "@antelopejs/interface-dms/base/block-types";
import { describeSchema } from "@antelopejs/interface-dms/base/block-registry/internal/describe";
import {
  ColumnDisplay,
  DefaultDisplays,
  type TableViewSourceColumn,
} from "@antelopejs/interface-dms/base/table-view";
import { displayIds } from "@antelopejs/interface-dms/base/table-view/internal/column-display";
import { allowedKeysError } from "../validation";
import { MONEY_UNITS } from "@antelopejs/interface-dms/base/types/money";
import { TONES } from "@antelopejs/interface-dms/base/types/tone";
import type { ColumnDisplay as MappedDisplay } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { cellDisplayIssues } from "../implementations/dms-builder/engine/cell-displays";
import { displayRefusal } from "../implementations/dms-builder/engine/column-display";
import { displayValuesDataType } from "./display-values";
import type { FixtureScope } from "./fixtures";
import type { MockupIssue } from "./model";
import {
  type ColumnType,
  type ColumnTypeScope,
  createColumnType,
  typeOptionsSchema,
} from "./table-column-types";
import { jsonObjectSchema, zodIssues } from "./model";
import { userText } from "./warning-text";

const badgeItemSchema = z
  .object({ value: z.string(), label: z.string(), tone: z.enum(TONES) })
  .strict();

/** How the builder draws a mapped column, as it proposes and writes it: a badge or a price. */
const mappedDisplaySchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("badge"), items: z.array(badgeItemSchema) })
    .strict(),
  z
    .object({
      kind: z.literal("price"),
      currency: z.string().optional(),
      unit: z.enum(MONEY_UNITS).optional(),
    })
    .strict(),
]) satisfies z.ZodType<MappedDisplay>;

/** A cell display of the TableView, as `{ type, options }` serializes one. */
const cellDisplaySchema = z
  .object({
    type: z.string(),
    options: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

/** A column's `display`, described for the JSON Schema: the builder's, or a cell display. */
export const COLUMN_DISPLAY_OPTION: BlockOptionSchema = {
  ...describeSchema(z.union([mappedDisplaySchema, cellDisplaySchema])),
  optional: true,
  description:
    'How the cells draw the column: the builder\'s display of a mapped column, { kind: "badge", items: [{ value, label, tone }] } on a string or select column or { kind: "price", currency?, unit? } (unit: "minor", whole cents, the default, or "major", a decimal amount) on a number or price column, else a cell display of the TableView, { type: "identity", options }, its options the ones its DefaultDisplays class takes, as builder_configure_field checks them.',
};

/** A column's `typeOptions`, described for the JSON Schema. */
export const COLUMN_TYPE_OPTIONS: BlockOptionSchema = {
  type: "object",
  optional: true,
  description:
    'The options of the column\'s data type, as its constructor takes them. A "company_number" needs { "country": "BE" or "FR" }; a "code" takes { "language" } ("text" by default); an "array" lists the fields of each item, { "of": { "<field>": "<data type id>" } }; a "relation" or a "cascader_relation" picks its rows from a fixture, { "rows": "fixture:<key>", "keyMapping": { "label", "value", "parent" } }, and its cells hold the related row, an object holding the label key.',
};

/** A column as a spec writes it: a `@Column`'s options and its display. */
export const columnSchema = z
  .object({
    name: z.string().optional(),
    description: z.string().optional(),
    type: z.string(),
    order: z.number().optional(),
    isVisible: z.boolean().optional(),
    filterable: z.boolean().optional(),
    cellWrap: z.boolean().optional(),
    size: z.number().optional(),
    sortable: z.boolean().optional(),
    display: jsonObjectSchema.optional(),
    group: z.string().optional(),
    typeOptions: typeOptionsSchema.optional(),
  })
  .strict();

export type SpecColumn = z.infer<typeof columnSchema>;

type BadgeDisplay = Extract<MappedDisplay, { kind: "badge" }>;

/** The badge a column is drawn with, when its display is one. */
export function badgeOf(column: SpecColumn): BadgeDisplay | undefined {
  const parsed = mappedDisplaySchema.safeParse(column.display);
  return parsed.success && parsed.data.kind === "badge"
    ? parsed.data
    : undefined;
}

/** The builder's declaration a column of each data type stands for, where the two differ. */
const DECLARATION_OF_TYPE = new Map([
  ["select", "string"],
  ["price", "number"],
]);

type CellDisplay = z.infer<typeof cellDisplaySchema>;

type CellDisplayOptions = NonNullable<CellDisplay["options"]>;

type CellDisplayClass = new (
  options?: CellDisplayOptions,
) => ColumnDisplay<CellDisplayOptions>;

/** A display drawn as the cell display `id`, holding the options a spec writes for it. */
function specDisplayClass(id: string): CellDisplayClass {
  class SpecCellDisplay extends ColumnDisplay<CellDisplayOptions> {}
  displayIds.set(SpecCellDisplay, id);
  return SpecCellDisplay;
}

/** The cell displays the DMS draws itself, by id. */
const CELL_DISPLAYS: ReadonlyMap<string, CellDisplayClass> = new Map(
  Object.values(DefaultDisplays).flatMap(
    (Display): [string, CellDisplayClass][] => {
      const id = displayIds.get(Display);
      return id === undefined ? [] : [[id, specDisplayClass(id)]];
    },
  ),
);

/** A column built: what `TableView.fromSource` takes, or why it cannot be built. */
type BuiltColumn =
  | { ok: true; column: TableViewSourceColumn }
  | { ok: false; issues: MockupIssue[] };

function refused(
  path: string,
  message: string,
  text: Pick<MockupIssue, "title" | "hint">,
): BuiltColumn {
  return { ok: false, issues: [{ path, message, ...text }] };
}

function typeOf(column: SpecColumn, where: ColumnTypeScope): ColumnType {
  return createColumnType(column.type, column.typeOptions, where);
}

function withType(
  column: SpecColumn,
  key: string,
  created: ColumnType,
  pointer: string,
): BuiltColumn {
  if (!created.ok) {
    if (created.reported) return { ok: false, issues: [] };
    return refused(`${pointer}/type`, created.message, {
      title: created.title,
      hint: created.hint,
    });
  }
  const {
    display: _display,
    group: _group,
    typeOptions: _typeOptions,
    ...options
  } = column;
  return {
    ok: true,
    column: { ...options, name: column.name ?? key, type: created.type },
  };
}

function mappedColumn(
  column: SpecColumn,
  key: string,
  display: MappedDisplay,
  pointer: string,
): BuiltColumn {
  const declared = DECLARATION_OF_TYPE.get(column.type) ?? column.type;
  const refusal = displayRefusal(display, declared);
  if (refusal) {
    return refused(
      `${pointer}/display`,
      refusal,
      userText(
        "The display does not fit the column",
        "Use a display its type takes",
      ),
    );
  }
  const drawn = displayValuesDataType(display);
  const own = column.type === drawn.$dataType ? column.typeOptions : undefined;
  const config = {
    ...own,
    ...drawn.config,
    ...(display.kind === "price" &&
      display.unit === undefined &&
      own?.unit !== undefined && { unit: own.unit }),
  };
  return withType(
    column,
    key,
    createColumnType(drawn.$dataType, config),
    pointer,
  );
}

function cellColumn(
  column: SpecColumn,
  key: string,
  display: CellDisplay,
  where: ColumnTypeScope,
): BuiltColumn {
  const { pointer } = where;
  const issues = cellDisplayIssues(display);
  const Display = CELL_DISPLAYS.get(display.type);
  if (issues.length > 0 || !Display) {
    return {
      ok: false,
      issues: issues.map((issue) => ({
        path: `${pointer}/display${issue.path}`,
        message: issue.message,
        ...(issue.path === "/type"
          ? userText("Unknown cell display", "Use a display the DMS draws")
          : userText(
              "The display refuses its options",
              "Use the options the display takes",
            )),
      })),
    };
  }
  const built = withType(column, key, typeOf(column, where), pointer);
  return built.ok
    ? {
        ok: true,
        column: { ...built.column, display: new Display(display.options) },
      }
    : built;
}

/**
 * The column `key` as `TableView.fromSource` takes it: its data type, the one
 * a badge or price display writes in its place, and its cell display.
 */
export function buildColumn(
  column: SpecColumn,
  key: string,
  pointer: string,
  scope: FixtureScope,
): BuiltColumn {
  const { display } = column;
  const where = { scope, pointer };
  if (!display) {
    return withType(column, key, typeOf(column, where), pointer);
  }
  const at = `${pointer}/display`;
  if (Object.hasOwn(display, "kind")) {
    const mapped = mappedDisplaySchema.safeParse(display, {
      error: allowedKeysError,
    });
    return mapped.success
      ? mappedColumn(column, key, mapped.data, pointer)
      : { ok: false, issues: zodIssues(at, mapped.error, display) };
  }
  const cell = cellDisplaySchema.safeParse(display, {
    error: allowedKeysError,
  });
  return cell.success
    ? cellColumn(column, key, cell.data, where)
    : { ok: false, issues: zodIssues(at, cell.error, display) };
}
