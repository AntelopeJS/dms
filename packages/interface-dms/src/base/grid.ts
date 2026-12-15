import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import { placeholderSample } from "./internal/placeholder-samples";

const GRID_COMPONENT_NAME = "dms-grid-block";
const GRID_ROW_COMPONENT_NAME = "dms-grid-row";
const GRID_DEFAULT_GAP = "1rem";
const GRID_DEFAULT_MIN_COLUMN_WIDTH = "240px";

/**
 * Options for Grid component
 */
export interface GridOptions {
  /**
   * Gap between rows and columns (CSS unit)
   * @default '1rem'
   */
  gap?: string;
  /**
   * Width below which a column is dropped rather than squeezed (CSS length).
   * The grid keeps as many columns as the available width affords at this
   * floor, up to the widest row's child count, so a row that does not fit
   * wraps instead of overflowing.
   * @default '240px'
   */
  minColumnWidth?: string;
}

/** The options `Grid` accepts. */
export const GridSchema = z.object({
  gap: ui(
    z
      .string()
      .default(GRID_DEFAULT_GAP)
      .describe("Gap between rows and columns, as a CSS length."),
    { label: "Gap", group: "layout" },
  ),
  minColumnWidth: ui(
    z
      .string()
      .default(GRID_DEFAULT_MIN_COLUMN_WIDTH)
      .describe("Width below which a column is dropped, as a CSS length."),
    { label: "Minimum column width", group: "layout" },
  ),
}) satisfies BlockOptionsFor<GridOptions>;

/**
 * Metadata a row's child carries to widen itself across columns. It belongs to
 * `GridRow` alone: a row is pinned to the full width (`1 / -1`), so a span on
 * the row itself would be inert.
 */
export const GridChildSchema = z.object({
  colSpan: ui(
    z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("Number of columns the child spans."),
    { label: "Column span", group: "layout", widget: "number", min: 1 },
  ),
});

/**
 * Grid - Responsive Grid Container
 *
 * A grid container that automatically calculates the number of columns based on
 * the maximum number of children in any row. Each GridRow child will be rendered
 * as a row in the grid.
 *
 * The column count is an upper bound, not a fixed value: columns narrower than
 * `minColumnWidth` are dropped, so on a narrow viewport a row wraps onto
 * several lines instead of overflowing. Rows share one template, so they stay
 * aligned on one another at every width.
 *
 * @example
 * ```typescript
 * Grid({ gap: '1rem' })
 *   .child('row1', GridRow()
 *     .child('col1', Card(...))
 *     .child('col2', Card(...))
 *   )
 *   .child('row2', GridRow()
 *     .child('col1', Card(...))
 *   )
 * ```
 *
 * @docsApi
 */
export function Grid(options?: GridOptions): ComponentBuilder<GridOptions> {
  return new ComponentBuilder<GridOptions>(GRID_COMPONENT_NAME)
    .options({
      gap: GRID_DEFAULT_GAP,
      minColumnWidth: GRID_DEFAULT_MIN_COLUMN_WIDTH,
      ...options,
    })
    .meta({
      name: "Grid",
      icon: "i-ph-grid-four",
      description:
        "Responsive grid container with automatic column calculation",
    });
}

/**
 * GridRow - Grid Row Component
 *
 * Represents a single row in a Grid. All children of a GridRow will be laid out
 * horizontally within that row, with equal spacing.
 *
 * @example
 * ```typescript
 * GridRow()
 *   .child('item1', Card(...))
 *   .child('item2', Card(...))
 * ```
 *
 * @docsApi
 */
export function GridRow(): ComponentBuilder {
  return new ComponentBuilder<unknown>(GRID_ROW_COMPONENT_NAME).meta({
    name: "GridRow",
    icon: "i-ph-rows",
    description: "Row within a grid container",
  });
}

RegisterBlockType({
  type: "Grid",
  componentName: GRID_COMPONENT_NAME,
  schema: GridSchema,
  container: true,
  allowedChildren: ["GridRow"],
  meta: {
    name: "Grid",
    icon: "i-ph-grid-four",
    description: "Responsive grid container laid out in rows.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: {
    options: { gap: "16px", minColumnWidth: "120px" },
    children: [
      {
        type: "GridRow",
        children: [
          placeholderSample("Column 1", { height: "72px" }),
          placeholderSample("Column 2", { height: "72px" }),
          placeholderSample("Column 3", { height: "72px" }),
        ],
      },
      {
        type: "GridRow",
        children: [
          {
            ...placeholderSample("Spans 2 columns", { height: "72px" }),
            colSpan: 2,
          },
          placeholderSample("Column 3", { height: "72px" }),
        ],
      },
    ],
  },
});

RegisterBlockType({
  type: "GridRow",
  componentName: GRID_ROW_COMPONENT_NAME,
  container: true,
  childMeta: GridChildSchema,
  meta: {
    name: "Grid row",
    icon: "i-ph-rows",
    description: "Row of a grid; its children are the columns.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: {
    parent: {
      type: "Grid",
      options: { gap: "16px", minColumnWidth: "120px" },
    },
    children: [
      placeholderSample("Column 1", { height: "72px" }),
      placeholderSample("Column 2", { height: "72px" }),
    ],
  },
});
