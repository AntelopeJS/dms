import { ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  type BlockSample,
  type BlockSampleChild,
  type BlockSampleVariant,
  RegisterBlockType,
  ui,
} from "./block-registry";
import { placeholderSample } from "./internal/placeholder-samples";

/**
 * Alignment options for stack layouts
 */
export type StackAlignment = "start" | "center" | "end" | "stretch";

/**
 * Distribution options for stack layouts
 */
export type StackDistribution =
  | "start"
  | "center"
  | "end"
  | "space-between"
  | "space-around"
  | "space-evenly";

/**
 * Options for HStack (Horizontal Stack) component
 */
export interface HStackOptions {
  /**
   * Vertical alignment of children
   * @default 'center'
   */
  alignment?: StackAlignment;

  /**
   * Horizontal distribution of children
   * @default 'start'
   */
  distribution?: StackDistribution;

  /**
   * Spacing between children (CSS unit)
   * @default '8px'
   */
  spacing?: string;

  /**
   * Whether to wrap children to next line when space runs out
   * @default false
   */
  wrap?: boolean;

  /**
   * Share of its parent stack's free space this stack takes, against its
   * siblings' (`2` beside a sibling at `1` takes two thirds). Unset, a stack
   * nested in an HStack shares the row equally with its sibling stacks, or
   * keeps its content width when the row has a Spacer to push it aside.
   */
  grow?: number;
}

/**
 * Options for VStack (Vertical Stack) component
 */
export interface VStackOptions {
  /**
   * Horizontal alignment of children
   * @default 'center'
   */
  alignment?: StackAlignment;

  /**
   * Vertical distribution of children
   * @default 'start'
   */
  distribution?: StackDistribution;

  /**
   * Spacing between children (CSS unit)
   * @default '8px'
   */
  spacing?: string;

  /**
   * Share of its parent stack's free space this stack takes, against its
   * siblings' (`2` beside a sibling at `1` takes two thirds). Unset, a stack
   * nested in an HStack shares the row equally with its sibling stacks, or
   * keeps its content width when the row has a Spacer to push it aside.
   */
  grow?: number;
}

/**
 * Options for Spacer component
 */
export interface SpacerOptions {
  /**
   * Minimum size of the spacer (CSS unit)
   * @default undefined (no minimum)
   */
  minSize?: string;

  /**
   * Maximum size of the spacer (CSS unit)
   * @default undefined (no maximum)
   */
  maxSize?: string;

  /**
   * Flex grow value
   * @default 1
   */
  grow?: number;
}

const H_STACK_COMPONENT_NAME = "dms-h-stack";
const V_STACK_COMPONENT_NAME = "dms-v-stack";
const SPACER_COMPONENT_NAME = "dms-stack-spacer";

const STACK_DEFAULTS = {
  alignment: "center",
  distribution: "start",
  spacing: "8px",
} as const;
const H_STACK_DEFAULT_WRAP = false;
const SPACER_DEFAULT_GROW = 1;

const ALIGNMENTS = ["start", "center", "end", "stretch"] as const;
const DISTRIBUTIONS = [
  "start",
  "center",
  "end",
  "space-between",
  "space-around",
  "space-evenly",
] as const;

const alignmentOption = () =>
  ui(
    z
      .enum(ALIGNMENTS)
      .default(STACK_DEFAULTS.alignment)
      .describe("Alignment of children across the stack."),
    { label: "Alignment", group: "layout", widget: "segmented" },
  );

const distributionOption = () =>
  ui(
    z
      .enum(DISTRIBUTIONS)
      .default(STACK_DEFAULTS.distribution)
      .describe("Distribution of children along the stack."),
    { label: "Distribution", group: "layout", widget: "select" },
  );

const spacingOption = () =>
  ui(
    z
      .string()
      .default(STACK_DEFAULTS.spacing)
      .describe("Space between children, as a CSS length."),
    { label: "Spacing", group: "layout" },
  );

const growOption = () =>
  ui(
    z
      .number()
      .min(0)
      .optional()
      .describe("Share of the parent stack's free space the stack takes."),
    { label: "Grow", group: "layout", widget: "number", min: 0 },
  );

/** The options `HStack` accepts. */
export const HStackSchema = z.object({
  alignment: alignmentOption(),
  distribution: distributionOption(),
  spacing: spacingOption(),
  wrap: ui(
    z
      .boolean()
      .default(H_STACK_DEFAULT_WRAP)
      .describe(
        "Wrap children onto a new line when the row runs out of space.",
      ),
    { label: "Wrap", group: "layout", widget: "switch" },
  ),
  grow: growOption(),
}) satisfies BlockOptionsFor<HStackOptions>;

/** The options `VStack` accepts. */
export const VStackSchema = z.object({
  alignment: alignmentOption(),
  distribution: distributionOption(),
  spacing: spacingOption(),
  grow: growOption(),
}) satisfies BlockOptionsFor<VStackOptions>;

/** The options `Spacer` accepts. */
export const SpacerSchema = z.object({
  minSize: ui(
    z.string().optional().describe("Smallest size the spacer shrinks to."),
    { label: "Minimum size", group: "layout" },
  ),
  maxSize: ui(
    z.string().optional().describe("Largest size the spacer grows to."),
    { label: "Maximum size", group: "layout" },
  ),
  grow: ui(
    z
      .number()
      .default(SPACER_DEFAULT_GROW)
      .describe("Share of the leftover space the spacer takes."),
    { label: "Grow", group: "layout", widget: "number", min: 0 },
  ),
}) satisfies BlockOptionsFor<SpacerOptions>;

/**
 * HStack - Horizontal Stack Layout
 *
 * Arranges child components in a horizontal row, similar to SwiftUI's HStack.
 * Supports alignment, distribution, and spacing configuration.
 *
 * @example
 * ```typescript
 * HStack({
 *   alignment: 'center',
 *   spacing: '16px',
 *   distribution: 'space-between'
 * })
 *   .child('item1', someComponent)
 *   .child('item2', anotherComponent)
 * ```
 *
 * @docsApi
 */
export function HStack(
  options?: HStackOptions,
): ComponentBuilder<HStackOptions> {
  return new ComponentBuilder<HStackOptions>(H_STACK_COMPONENT_NAME)
    .options({
      ...STACK_DEFAULTS,
      wrap: H_STACK_DEFAULT_WRAP,
      ...options,
    })
    .meta({
      name: "HStack",
      icon: "i-ph-columns",
    });
}

/**
 * VStack - Vertical Stack Layout
 *
 * Arranges child components in a vertical column, similar to SwiftUI's VStack.
 * Supports alignment, distribution, and spacing configuration.
 *
 * @example
 * ```typescript
 * VStack({
 *   alignment: 'start',
 *   spacing: '12px',
 *   distribution: 'space-between'
 * })
 *   .child('item1', someComponent)
 *   .child('item2', anotherComponent)
 * ```
 *
 * @docsApi
 */
export function VStack(
  options?: VStackOptions,
): ComponentBuilder<VStackOptions> {
  return new ComponentBuilder<VStackOptions>(V_STACK_COMPONENT_NAME)
    .options({
      ...STACK_DEFAULTS,
      ...options,
    })
    .meta({
      name: "VStack",
      icon: "i-ph-rows",
    });
}

/**
 * Spacer - Flexible Space Component
 *
 * Fills available space in a stack layout, similar to SwiftUI's Spacer.
 * Useful for pushing components apart or creating dynamic spacing.
 *
 * @example
 * ```typescript
 * // Push components to edges
 * HStack()
 *   .child('left', Text('Left'))
 *   .child('spacer', Spacer())
 *   .child('right', Text('Right'))
 *
 * // Limited spacer
 * VStack()
 *   .child('top', Text('Top'))
 *   .child('spacer', Spacer({ maxSize: '50px' }))
 *   .child('bottom', Text('Bottom'))
 * ```
 *
 * @docsApi
 */
export function Spacer(
  options?: SpacerOptions,
): ComponentBuilder<SpacerOptions> {
  return new ComponentBuilder<SpacerOptions>(SPACER_COMPONENT_NAME)
    .options({
      grow: SPACER_DEFAULT_GROW,
      ...options,
    })
    .meta({
      name: "Spacer",
      icon: "i-ph-arrow-line-right",
    });
}

const STACK_ALIGNMENT_TABS = [
  ["start", "Start"],
  ["center", "Center"],
  ["end", "End"],
  ["stretch", "Stretch"],
] as const satisfies ReadonlyArray<readonly [StackAlignment, string]>;

/** The tabs of a stack's sample, one per alignment: the first is the sample itself, the others its variants. */
function alignmentTabs(
  sampleOf: (alignment: StackAlignment) => BlockSample,
): BlockSample {
  const [[firstAlignment, firstLabel], ...others] = STACK_ALIGNMENT_TABS;
  return {
    ...sampleOf(firstAlignment),
    label: firstLabel,
    variants: others.map(([alignment, label]): BlockSampleVariant => ({
      ...sampleOf(alignment),
      id: alignment,
      label,
    })),
  };
}

const H_STACK_ITEM_WIDTH = "120px";

const H_STACK_ITEMS: BlockSampleChild[] = [
  placeholderSample("40px", { height: "40px", width: H_STACK_ITEM_WIDTH }),
  placeholderSample("72px", { height: "72px", width: H_STACK_ITEM_WIDTH }),
  placeholderSample("56px", { height: "56px", width: H_STACK_ITEM_WIDTH }),
];

/** Stretch only shows on children with no height of their own: the tallest sets the row's. */
const H_STACK_STRETCH_ITEMS: BlockSampleChild[] = [
  placeholderSample("144px", { height: "144px", width: H_STACK_ITEM_WIDTH }),
  placeholderSample("Stretched", { width: H_STACK_ITEM_WIDTH }),
  placeholderSample("Stretched", { width: H_STACK_ITEM_WIDTH }),
];

const V_STACK_ITEM_HEIGHT = "48px";

const V_STACK_ITEMS: BlockSampleChild[] = [
  placeholderSample("160px", { height: V_STACK_ITEM_HEIGHT, width: "160px" }),
  placeholderSample("240px", { height: V_STACK_ITEM_HEIGHT, width: "240px" }),
];

/** Stretch only shows on children with no width of their own: they take the column's. */
const V_STACK_STRETCH_ITEMS: BlockSampleChild[] = [
  placeholderSample("Stretched", { height: V_STACK_ITEM_HEIGHT }),
  placeholderSample("Stretched", { height: V_STACK_ITEM_HEIGHT }),
];

RegisterBlockType({
  type: "HStack",
  componentName: H_STACK_COMPONENT_NAME,
  schema: HStackSchema,
  container: true,
  meta: {
    name: "Horizontal stack",
    icon: "i-ph-columns",
    description: "Lays its children out in a row.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: alignmentTabs((alignment) => ({
    options: { alignment, distribution: "space-between", spacing: "16px" },
    children: alignment === "stretch" ? H_STACK_STRETCH_ITEMS : H_STACK_ITEMS,
  })),
});

RegisterBlockType({
  type: "VStack",
  componentName: V_STACK_COMPONENT_NAME,
  schema: VStackSchema,
  container: true,
  meta: {
    name: "Vertical stack",
    icon: "i-ph-rows",
    description: "Lays its children out in a column.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: alignmentTabs((alignment) => ({
    options: { alignment, spacing: "12px" },
    children: alignment === "stretch" ? V_STACK_STRETCH_ITEMS : V_STACK_ITEMS,
  })),
});

RegisterBlockType({
  type: "Spacer",
  componentName: SPACER_COMPONENT_NAME,
  schema: SpacerSchema,
  meta: {
    name: "Spacer",
    icon: "i-ph-arrow-line-right",
    description: "Flexible gap that pushes stack children apart.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: {
    parent: {
      type: "HStack",
      before: [placeholderSample("Left", { height: "48px", width: "120px" })],
      after: [placeholderSample("Right", { height: "48px", width: "120px" })],
    },
  },
});
