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
import { blockCardOption } from "./display";
import type { BaseComponentProps } from "./types";

/** The options `Section` takes. */
export interface SectionProps extends BaseComponentProps {
  /** Heading above the card (i18n key with `$` or literal). */
  title?: string;
  /** One line under the heading. */
  description?: string;
  /** Destructive actions: the frame and the title turn to the error color. */
  danger?: boolean;
  /**
   * The card frame around the children. Defaults to `true`; off for grids
   * and custom layouts.
   */
  card?: boolean;
}

/** How a field row lays its label and control out. */
export const FIELD_ROW_LAYOUTS = ["inline", "form", "stack"] as const;
export type FieldRowLayout = (typeof FIELD_ROW_LAYOUTS)[number];

/** The options `FieldRow` takes. */
export interface FieldRowProps extends BaseComponentProps {
  /** Row label (i18n key with `$` or literal). */
  label?: string;
  /** Help text under the label. */
  description?: string;
  /**
   * `inline` (default): label left, compact control right — switches, selects,
   * buttons. `form`: a 240px label column beside a full-width control. `stack`:
   * the label above the control.
   */
  layout?: FieldRowLayout;
  /** Red asterisk after the label. */
  required?: boolean;
  /** Dims the whole row. */
  disabled?: boolean;
}

/** Slot a child fills inline after the section's title (a count, a status pill). */
export const SECTION_BADGE_SLOT = "badge";
/** Slot a child fills right of the section's heading (a section-level action). */
export const SECTION_TRAIL_SLOT = "trail";
/** Slot a child fills in the muted band at the bottom of the card. Not drawn with `card: false`. */
export const SECTION_FOOTER_SLOT = "footer";

const SECTION_COMPONENT_NAME = "dms-section-block";
const FIELD_ROW_COMPONENT_NAME = "dms-field-row-block";
const SECTION_ICON = "i-ph-rows";
const FIELD_ROW_ICON = "i-ph-text-columns";

/**
 * Section - a titled settings block.
 *
 * A heading and a one-line description above a card whose children — field
 * rows, a form, a list — are set apart by hairlines. A `Form` placed in a
 * framed section drops its own card and lays its fields out as the section's
 * rows.
 *
 * @example
 * ```typescript
 * Section({ title: "Workspace", description: "How the workspace appears." })
 *   .child("name", FieldRow({ label: "Name", layout: "form" }).child("v", …))
 *   .child("form", Form({ fields, submitUrl }))
 * ```
 *
 * @docsApi
 */
export function Section(
  options?: SectionProps,
): ComponentBuilder<SectionProps> {
  return new ComponentBuilder<SectionProps>(SECTION_COMPONENT_NAME)
    .options({ ...options })
    .meta({
      name: options?.title || "Section",
      icon: SECTION_ICON,
    });
}

/**
 * FieldRow - one row of a section: a label with its help text
 * and the control its child block renders — a button, a status, a meter.
 *
 * Fields that are filled in and submitted belong to a `Form`, which owns their
 * values, validation and submit; a field row holds a block that stands on its
 * own.
 *
 * @example
 * ```typescript
 * FieldRow({ label: "Seats", description: "Billed monthly." })
 *   .child("meter", Meter({ value: 8, max: 10 }))
 * ```
 *
 * @docsApi
 */
export function FieldRow(
  options?: FieldRowProps,
): ComponentBuilder<FieldRowProps> {
  return new ComponentBuilder<FieldRowProps>(FIELD_ROW_COMPONENT_NAME)
    .options({ ...options })
    .meta({
      name: options?.label || "Field row",
      icon: FIELD_ROW_ICON,
    });
}

/** The options `Section` accepts. */
export const SectionSchema = z.object({
  title: ui(z.string().optional().describe("Heading above the card."), {
    label: "Title",
    group: "content",
  }),
  description: ui(z.string().optional().describe("Line under the heading."), {
    label: "Description",
    group: "content",
    widget: "textarea",
  }),
  danger: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Draws the section in red, for actions that delete or cannot be undone.",
      ),
    { label: "Danger zone", group: "appearance", widget: "switch" },
  ),
  card: blockCardOption(true),
}) satisfies BlockOptionsFor<SectionProps>;

/** The options `FieldRow` accepts. */
export const FieldRowSchema = z.object({
  label: ui(
    z
      .string()
      .optional()
      .describe(
        "Names the row. Without a label and a help text, the control takes the full width.",
      ),
    { label: "Label", group: "content" },
  ),
  description: ui(
    z.string().optional().describe("Small muted text under the label."),
    { label: "Help text", group: "content", widget: "textarea" },
  ),
  layout: ui(
    z
      .enum(FIELD_ROW_LAYOUTS)
      .optional()
      .describe(
        "`inline` puts a compact control on the right, `form` a full-width control beside the label, `stack` the control under it. Defaults to `inline`.",
      ),
    { label: "Layout", group: "layout", widget: "segmented" },
  ),
  required: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Draws a red asterisk after the label. It checks nothing. Defaults to `false`.",
      ),
    { label: "Required mark", group: "appearance", widget: "switch" },
  ),
  disabled: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Dims the row. The control in it stays usable. Defaults to `false`.",
      ),
    { label: "Disabled", group: "appearance", widget: "switch" },
  ),
}) satisfies BlockOptionsFor<FieldRowProps>;

function fieldRowSample(
  id: string,
  options: { label: string; description: string },
  control: BlockSampleChild,
): BlockSampleChild {
  return { type: "FieldRow", id, options: { ...options }, children: [control] };
}

const SECTION_BADGE_CHILD: BlockSampleChild = {
  ...placeholderSample("Badge", { height: "20px", width: "48px" }),
  slot: SECTION_BADGE_SLOT,
};

const SECTION_TRAIL_CHILD: BlockSampleChild = {
  ...placeholderSample("Trail", { height: "28px", width: "88px" }),
  slot: SECTION_TRAIL_SLOT,
};

const SECTION_FOOTER_CHILD: BlockSampleChild = {
  ...placeholderSample("Footer", { height: "28px", width: "160px" }),
  slot: SECTION_FOOTER_SLOT,
};

const SECTION_ROWS: BlockSampleChild[] = [
  fieldRowSample(
    "digest",
    { label: "Weekly digest", description: "A summary every Monday." },
    placeholderSample("Switch", { height: "32px", width: "64px" }),
  ),
  fieldRowSample(
    "alerts",
    { label: "Billing alerts", description: "Failed payments and renewals." },
    placeholderSample("Select", { height: "32px", width: "120px" }),
  ),
];

const SECTION_SAMPLE_BODY: BlockSample = {
  options: {
    title: "Notifications",
    description: "Choose what we email you.",
  },
  children: [
    ...SECTION_ROWS,
    SECTION_BADGE_CHILD,
    SECTION_TRAIL_CHILD,
    SECTION_FOOTER_CHILD,
  ],
};

const SECTION_UNFRAMED_TAB: BlockSampleVariant = {
  id: "unframed",
  label: "Unframed",
  options: { ...SECTION_SAMPLE_BODY.options, card: false },
  children: [...SECTION_ROWS, SECTION_BADGE_CHILD, SECTION_TRAIL_CHILD],
};

const SECTION_DANGER_TAB: BlockSampleVariant = {
  id: "danger",
  label: "Danger",
  options: {
    title: "Danger zone",
    description: "These actions cannot be undone.",
    danger: true,
  },
  children: [
    fieldRowSample(
      "transfer",
      {
        label: "Transfer ownership",
        description: "Hand the workspace to another admin.",
      },
      placeholderSample("Button", { height: "32px", width: "96px" }),
    ),
    fieldRowSample(
      "delete",
      {
        label: "Delete workspace",
        description: "Removes every project for good.",
      },
      placeholderSample("Button", { height: "32px", width: "96px" }),
    ),
    SECTION_BADGE_CHILD,
    SECTION_TRAIL_CHILD,
    SECTION_FOOTER_CHILD,
  ],
};

RegisterBlockType({
  type: "Section",
  componentName: SECTION_COMPONENT_NAME,
  schema: SectionSchema,
  container: true,
  slots: [
    {
      id: SECTION_BADGE_SLOT,
      label: "Title badge",
      description: "One block inline after the title, such as a count.",
    },
    {
      id: SECTION_TRAIL_SLOT,
      label: "Heading action",
      description: "One block right of the heading.",
    },
    {
      id: SECTION_FOOTER_SLOT,
      label: "Footer",
      description: "One block in the muted band at the bottom of the card.",
    },
  ],
  meta: {
    name: "Section",
    icon: SECTION_ICON,
    description: "Titled card of settings rows, a form or a list.",
    group: "layout",
    level: "molecule",
    madeOf: ["card"],
  },
  sample: {
    ...SECTION_SAMPLE_BODY,
    label: "Framed",
    variants: [SECTION_UNFRAMED_TAB, SECTION_DANGER_TAB],
  },
});

const FIELD_ROW_SAMPLE_BODY: BlockSample = {
  options: {
    label: "Email address",
    description: "Receipts are sent here.",
    required: true,
  },
  children: [placeholderSample("Control", { height: "32px", width: "120px" })],
};

RegisterBlockType({
  type: "FieldRow",
  componentName: FIELD_ROW_COMPONENT_NAME,
  schema: FieldRowSchema,
  container: true,
  meta: {
    name: "Field row",
    icon: FIELD_ROW_ICON,
    description: "Labelled row holding one block, inside a section.",
    group: "layout",
    level: "atom",
    madeOf: [],
  },
  sample: {
    ...FIELD_ROW_SAMPLE_BODY,
    options: { ...FIELD_ROW_SAMPLE_BODY.options, layout: "inline" },
    label: "Inline",
    variants: [
      {
        ...FIELD_ROW_SAMPLE_BODY,
        id: "stack",
        label: "Stack",
        options: { ...FIELD_ROW_SAMPLE_BODY.options, layout: "stack" },
      },
      {
        ...FIELD_ROW_SAMPLE_BODY,
        id: "disabled",
        label: "Disabled",
        options: { ...FIELD_ROW_SAMPLE_BODY.options, disabled: true },
      },
    ],
  },
});
