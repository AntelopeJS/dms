import type { BlockOptionSchema } from "@antelopejs/interface-dms/base/block-types";
import { describeSchema } from "@antelopejs/interface-dms/base/block-registry/internal/describe";
import { getDataTypeId } from "@antelopejs/interface-dms/base/data-types";
import type { TableViewSourceColumn } from "@antelopejs/interface-dms/base/table-view";
import { z } from "zod";
import type { JsonObject, MockupIssue } from "./model";
import { jsonObjectSchema } from "./model";
import { userText } from "./warning-text";

const FOOTER_SUMMARY_OPERATIONS = ["sum", "count"] as const;

const LEGEND_TYPE_ID = "select";

const summaryFormatSchema = z
  .object({
    style: z.enum(["decimal", "percent", "currency"]).optional(),
    currency: z.string().optional(),
    notation: z.enum(["standard", "compact"]).optional(),
    minimumFractionDigits: z.number().optional(),
    maximumFractionDigits: z.number().optional(),
  })
  .strict();

const summarySchema = z
  .object({
    label: z.string(),
    field: z.string().optional(),
    op: z.enum(FOOTER_SUMMARY_OPERATIONS),
    format: summaryFormatSchema.optional(),
  })
  .strict();

/** The footer band's options a mockup table takes, as `footer` writes them. */
export const footerSchema = z.object({
  countLabel: z.string().optional(),
  hint: z.string().optional(),
  legend: z
    .string()
    .optional()
    .describe(
      "A select column whose items, with their colours, the footer lists as a legend.",
    ),
  summary: z
    .array(summarySchema)
    .optional()
    .describe(
      'Figures next to the count, computed over every row the table lists: { label, op: "sum" with a field, or "count", format? }. A figure has no where rule in a mockup.',
    ),
});

export type TableFooter = z.infer<typeof footerSchema>;

type FooterFigure = NonNullable<TableFooter["summary"]>[number];

/** {@link footerSchema}, described for the JSON Schema. */
export function describeFooterOption(): BlockOptionSchema {
  return {
    ...describeSchema(footerSchema),
    optional: true,
    description:
      "The footer band: the row count's countLabel and hint, the summary figures computed over every listed row, and the legend of a select column.",
  };
}

/**
 * The id a mockup's summary route knows a figure by: its operation, and the
 * field a sum adds up. The preview frame computes it from the rows.
 */
function summaryId({ op, field }: FooterFigure): string {
  return op === "sum" && field !== undefined ? `sum:${field}` : op;
}

/** What a footer gets wrong about the table's columns. */
export function footerIssues(
  footer: TableFooter | undefined,
  columns: Record<string, TableViewSourceColumn>,
  pointer: string,
): MockupIssue[] {
  if (!footer) return [];
  const issues: MockupIssue[] = [];
  const at = `${pointer}/footer`;
  if (footer.legend !== undefined) {
    const column = Object.hasOwn(columns, footer.legend)
      ? columns[footer.legend]
      : undefined;
    if (!column || getDataTypeId(column.type) !== LEGEND_TYPE_ID) {
      issues.push({
        path: `${at}/legend`,
        message: `the footer legend must name a select column, and "${footer.legend}" is ${column ? getDataTypeId(column.type) : "not a column of the table"}: give the column a badge display`,
        ...userText(
          `The footer legend cannot list "${footer.legend}"`,
          "Name a select column",
        ),
      });
    }
  }
  (footer.summary ?? []).forEach((figure, index) => {
    const where = `${at}/summary/${index}`;
    if (figure.op === "sum" && !figure.field) {
      issues.push({
        path: `${where}/field`,
        message: `the figure "${figure.label}" sums no field: give it a field`,
        ...userText(
          `"${figure.label}" sums no field`,
          "Name the column to sum",
        ),
      });
    } else if (
      figure.field !== undefined &&
      !Object.hasOwn(columns, figure.field)
    ) {
      issues.push({
        path: `${where}/field`,
        message: `the table has no column "${figure.field}"; its columns are ${Object.keys(columns).join(", ")}`,
        ...userText(
          `The table has no column "${figure.field}"`,
          "Use a column of the table",
        ),
      });
    }
  });
  return issues;
}

/** The footer as it reaches the client: each figure under the id the frame answers it by. */
export function serializeFooter(footer: TableFooter): JsonObject {
  const { summary, ...texts } = footer;
  return jsonObjectSchema.parse(
    JSON.parse(
      JSON.stringify({
        ...texts,
        ...(summary && {
          summary: summary.map((figure) => ({
            ...figure,
            id: summaryId(figure),
          })),
        }),
      }),
    ),
  );
}
