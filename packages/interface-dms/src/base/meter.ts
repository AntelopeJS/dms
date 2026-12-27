import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import {
  blockActionsOption,
  blockCardOption,
  blockFetchUrlMethodOption,
  blockFetchUrlOption,
  type BlockLinkAction,
  blockPeriodScopeOption,
  blockRealtimeTopicOption,
} from "./display";
import { toneEnum } from "./internal/display";
import { blockTextSchema } from "./internal/composed-text";
import type { BaseComponentProps, EnumOption } from "./types";
import type { BlockText } from "./types/composed-text";
import type { HttpMethod } from "./types/http";
import { TONES } from "./types/tone";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";

/**
 * Fill tones of a meter: the semantic tones plus `soft`, the pale primary of
 * what is pending or reserved.
 */
export const METER_TONES = [...TONES, "soft"] as const;
export type MeterTone = (typeof METER_TONES)[number];

/** Value text right of the label: `8 / 10`, `80%`, `8` or none. */
export const METER_FORMATS = ["fraction", "percent", "value", "none"] as const;
export type MeterFormat = (typeof METER_FORMATS)[number];

/** Bar height: `xs` 4px, `sm` 6px, `md` 8px. */
export const METER_SIZES = ["xs", "sm", "md"] as const;
export type MeterSize = (typeof METER_SIZES)[number];

/** One stacked fill of a meter. */
export interface MeterSegment {
  /** Amount in the unit of the meter's `max`. */
  value: number;
  /** Defaults to `primary`. */
  tone?: MeterTone;
  /**
   * Legend text ("6 members"): a literal, a `$`-prefixed i18n key, or a
   * `ComposedText` (`{ key: "media.storage.files", params: { count: { type:
   * "count", value: 6 } } }`).
   */
  label?: BlockText;
}

/** The options `Meter` takes. */
export interface MeterProps extends BaseComponentProps {
  /** Name of the measure ("Seats"). */
  label?: string;
  /** Dimmed note after the label ("8 in use · 2 free"); a `BlockText`. */
  hint?: BlockText;
  /** Filled amount; ignored when `segments` is set. */
  value?: number;
  /** Total the bar stands for. Defaults to 100. */
  max?: number;
  /** Stacked fills, drawn in order. */
  segments?: MeterSegment[];
  /** Shows the segment labels under the bar. */
  legend?: boolean;
  /** Value text right of the label. Defaults to `fraction`. */
  format?: MeterFormat;
  /** Replaces the formatted value text; a `BlockText`. */
  valueLabel?: BlockText;
  /** Fill tone of a single value. Defaults to `primary`. */
  tone?: MeterTone;
  /**
   * Percent of `max` from which the fill turns warning. With `segments`, only
   * the written amount changes its color.
   */
  warnAt?: number;
  /**
   * Percent of `max` from which the fill turns error. With `segments`, only the
   * written amount changes its color.
   */
  errorAt?: number;
  /** Defaults to `sm`. */
  size?: MeterSize;
  /**
   * Endpoint answering an object with any of `{ value, max, segments, hint,
   * valueLabel }`, for figures that change per request (seats used, quota
   * left). A meter is one measure, so unlike the list blocks it reads an
   * object rather than `{ items }`. `{{params.X}}` and `{{query.X}}` name
   * the page URL, as in `BlockItemsSource.fetchUrl`.
   */
  fetchUrl?: string;
  /** Defaults to `GET`. */
  fetchUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Id of the `PeriodSelector` the figures follow, as in
   * `BlockItemsSource.periodScope`.
   */
  periodScope?: string;
  /**
   * Topics whose events make the meter read `fetchUrl` again, as in
   * `BlockItemsSource.realtimeTopic`.
   */
  realtimeTopic?: string | string[];
  /** Wraps the meter in a padded card. Defaults to `false`. */
  card?: boolean;
  /** Link buttons under the bar, on the right ("Manage members"). */
  actions?: BlockLinkAction[];
}

const METER_COMPONENT_NAME = "dms-meter-block";
const DEFAULT_ICON = "i-ph-gauge";

/**
 * Meter - an "x of y" bar: seats, quotas, storage, coverage.
 *
 * One value or stacked segments with a legend, the value as a fraction or a
 * percentage, and thresholds turning the bar warning or error.
 *
 * @example
 * ```typescript
 * Meter({
 *   label: "Seats",
 *   max: 10,
 *   segments: [
 *     { value: 6, label: "6 members" },
 *     { value: 2, tone: "soft", label: "2 pending invites" },
 *   ],
 *   legend: true,
 *   warnAt: 80,
 * })
 * ```
 *
 * @docsApi
 */
export function Meter(options?: MeterProps): ComponentBuilder<MeterProps> {
  return attachRealtimeTopicsHook(
    new ComponentBuilder<MeterProps>(METER_COMPONENT_NAME)
      .options({ ...options })
      .meta({
        name: options?.label || "Meter",
        icon: DEFAULT_ICON,
      }),
    options?.realtimeTopic,
  );
}

const MeterSegmentSchema = z.object({
  value: ui(z.number(), { label: "Value", widget: "number" }),
  tone: ui(toneEnum(METER_TONES).optional(), {
    label: "Tone",
    widget: "select",
  }),
  label: ui(blockTextSchema().optional(), { label: "Legend", widget: "text" }),
}) satisfies BlockOptionsFor<MeterSegment>;

/** The options `Meter` accepts. */
export const MeterSchema = z.object({
  label: ui(z.string().optional().describe("Name of the measure."), {
    label: "Label",
    group: "content",
  }),
  hint: ui(
    blockTextSchema()
      .optional()
      .describe('Dimmed note after the label, such as "8 in use, 2 free".'),
    {
      label: "Hint",
      group: "content",
      widget: "text",
    },
  ),
  value: ui(z.number().optional().describe("How much of the bar is filled."), {
    label: "Value",
    group: "data",
    widget: "number",
  }),
  max: ui(z.number().optional().describe("The amount a full bar stands for."), {
    label: "Maximum",
    group: "data",
    widget: "number",
    min: 0,
  }),
  segments: ui(
    z
      .array(MeterSegmentSchema)
      .optional()
      .describe(
        "Several amounts stacked in one bar, in order; they replace the value.",
      ),
    {
      label: "Segments",
      group: "data",
    },
  ),
  legend: ui(
    z
      .boolean()
      .optional()
      .describe("Names the segments under the bar; off when left out."),
    {
      label: "Show legend",
      group: "appearance",
      widget: "switch",
    },
  ),
  format: ui(
    z
      .enum(METER_FORMATS)
      .optional()
      .describe(
        "How the amount is written beside the label; as a fraction (8 / 10) when left out.",
      ),
    {
      label: "Value text",
      group: "appearance",
      widget: "segmented",
    },
  ),
  valueLabel: ui(
    blockTextSchema()
      .optional()
      .describe("Text shown in place of the written amount."),
    {
      label: "Custom value text",
      group: "content",
      widget: "text",
    },
  ),
  tone: ui(
    toneEnum(METER_TONES)
      .optional()
      .describe("Colour of the bar for a single value; primary when left out."),
    {
      label: "Tone",
      group: "appearance",
      widget: "select",
    },
  ),
  warnAt: ui(
    z
      .number()
      .optional()
      .describe(
        "The bar turns to a warning colour from this percent of the maximum.",
      ),
    {
      label: "Warning from",
      group: "behavior",
      widget: "number",
      min: 0,
      max: 100,
    },
  ),
  errorAt: ui(
    z
      .number()
      .optional()
      .describe(
        "The bar turns to an error colour from this percent of the maximum.",
      ),
    {
      label: "Error from",
      group: "behavior",
      widget: "number",
      min: 0,
      max: 100,
    },
  ),
  size: ui(
    z
      .enum(METER_SIZES)
      .optional()
      .describe("Height of the bar: 4, 6 (when left out) or 8 pixels."),
    {
      label: "Size",
      group: "appearance",
      widget: "segmented",
    },
  ),
  fetchUrl: blockFetchUrlOption(
    "Where the figures come from.",
    "periodScope",
    "value",
  ),
  fetchUrlMethod: blockFetchUrlMethodOption(),
  periodScope: blockPeriodScopeOption(),
  realtimeTopic: blockRealtimeTopicOption(),
  card: blockCardOption(false),
  actions: blockActionsOption("Buttons under the bar, each opening a page."),
}) satisfies BlockOptionsFor<MeterProps>;

RegisterBlockType({
  type: "Meter",
  componentName: METER_COMPONENT_NAME,
  schema: MeterSchema,
  meta: {
    name: "Meter",
    icon: DEFAULT_ICON,
    description: "An x-of-y bar for seats, quotas and coverage.",
    group: "visualization",
    level: "molecule",
    madeOf: ["card", "button"],
  },
  read: {
    source: { option: "fetchUrl" },
    answer: {
      fields: [
        { field: "value", header: "Value", type: "number" },
        { field: "max", header: "Maximum", type: "number" },
        { field: "segments", header: "Segments" },
        { field: "hint", header: "Hint" },
        { field: "valueLabel", header: "Value as written" },
      ],
    },
  },
  sample: {
    label: "Single value",
    options: {
      label: "Storage",
      hint: "Resets on the 1st",
      value: 86,
      max: 100,
      valueLabel: "86 GB of 100 GB",
      warnAt: 80,
      size: "md",
      card: true,
      actions: [{ label: "Upgrade storage", to: "#", icon: "i-ph-arrow-up" }],
    },
    variants: [
      {
        id: "segments",
        label: "Segments",
        options: {
          label: "Seats",
          hint: "2 free",
          max: 10,
          segments: [
            { value: 6, label: "6 members" },
            { value: 2, tone: "soft", label: "2 pending invites" },
          ],
          legend: true,
          format: "fraction",
          card: true,
          actions: [{ label: "Manage members", to: "#" }],
        },
      },
    ],
  },
});
