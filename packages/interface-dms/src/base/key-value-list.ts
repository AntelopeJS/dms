import { ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  type BlockSample,
  RegisterBlockType,
  ui,
} from "./block-registry";
import {
  blockCardOption,
  type BlockItemsSource,
  blockItemsSourceOptions,
  blockMoneyUnitOption,
} from "./display";
import { toneEnum } from "./internal/display";
import { TONES, type Tone } from "./types/tone";
import { blockTextSchema } from "./internal/composed-text";
import type { BaseComponentProps } from "./types";
import { MONEY_UNITS, type MoneyUnit } from "./types/money";
import type { BlockText } from "./types/composed-text";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";

/**
 * How a value is drawn: `text` plain, `status` a tinted pill, `money` a
 * currency amount, `date` a localized date, `link` an accent link, `mono` an
 * identifier or a figure in the mono font.
 */
export const KEY_VALUE_TYPES = [
  "text",
  "status",
  "money",
  "date",
  "link",
  "mono",
] as const;

export type KeyValueType = (typeof KEY_VALUE_TYPES)[number];

/** One label / value row. */
export interface KeyValueListItem {
  /** Stable key; the position is used without one. */
  id?: string;
  /** `$`-prefixed for an i18n key, or a `ComposedText`. */
  label: BlockText;
  /**
   * Raw value: an ISO date for `date`, a number for `money` (in minor units
   * unless `unit` says `"major"`). A
   * `ComposedText` is composed in the reader's language and drawn as text, or
   * as a pill when the `type` is `status`. The other types do not change it:
   * its parameters already say how each value is written.
   */
  value?: BlockText | number | null;
  /** How the value is drawn. Defaults to `text`. */
  type?: KeyValueType;
  /**
   * Route, `#anchor` or URL the value links to. Takes the page URL tokens
   * (`{{params.X}}`, `{{query.X}}`).
   */
  to?: string;
  /** Text colour, or the pill tone of a `status` value. */
  tone?: Tone;
  /** Dim note after the value: a string or a `ComposedText`. */
  detail?: BlockText;
  /** ISO 4217 code of a `money` value; overrides the list's `currency`. */
  currency?: string;
  /** How a `money` value is stored (see {@link MoneyUnit}); overrides the list's `unit`. */
  unit?: MoneyUnit;
  /** Draws a button copying the value as it is shown. */
  copy?: boolean;
  /**
   * Text the copy button copies instead of the shown value (a full URL behind
   * a short label). Implies `copy`.
   */
  copyValue?: string;
}

/** The options `KeyValueList` takes. */
export interface KeyValueListProps
  extends BaseComponentProps, BlockItemsSource {
  /** Rows shown when no data source is set, in order. */
  items?: KeyValueListItem[];
  /** Tighter rows, for side panels. */
  dense?: boolean;
  /**
   * Columns (1–3) once the list itself is wide enough: two from 560px, three
   * from 840px of its own width (a drawer, a card), one below.
   */
  columns?: number;
  /** Default ISO 4217 code of `money` values; the project's currency when unset. */
  currency?: string;
  /**
   * How `money` values are stored (see {@link MoneyUnit}): `"minor"` by
   * default, so 129900 reads "€1,299.00"; `"major"` reads 1299 the same way.
   */
  unit?: MoneyUnit;
  /** Eyebrow title of the card head. */
  title?: string;
  /** Card surface around the list; turn it off inside a `Card` block. */
  card?: boolean;
}

const KEY_VALUE_LIST_COMPONENT_NAME = "dms-key-value-list-block";
const KEY_VALUE_LIST_ICON = "i-ph-list-dashes";
const KEY_VALUE_LIST_DEFAULTS = { card: true, columns: 1 } as const;

/**
 * KeyValueList — label / value rows (an account summary, a record's facts, a
 * recap), each value drawn by its type.
 *
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `KeyValueList()`.
 *
 * @example
 * ```typescript
 * KeyValueList({
 *   title: "Subscription",
 *   items: [
 *     { label: "Plan", value: "Business" },
 *     { label: "Status", value: "Past due", type: "status", tone: "error" },
 *     { label: "Next invoice", value: 58800, type: "money" },
 *   ],
 * })
 * ```
 *
 * @docsApi
 */
export function KeyValueList(
  options?: KeyValueListProps,
): ComponentBuilder<KeyValueListProps> {
  return attachRealtimeTopicsHook(
    new ComponentBuilder<KeyValueListProps>(KEY_VALUE_LIST_COMPONENT_NAME)
      .options({ ...KEY_VALUE_LIST_DEFAULTS, ...options })
      .meta({
        name: options?.title || "Key / value list",
        icon: KEY_VALUE_LIST_ICON,
      }),
    options?.realtimeTopic,
  );
}

const KeyValueListItemSchema = z.object({
  id: ui(z.string().optional(), { label: "Key", advanced: true }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  value: ui(z.union([blockTextSchema(), z.number()]).nullable().optional(), {
    label: "Value",
    widget: "text",
  }),
  type: ui(z.enum(KEY_VALUE_TYPES).optional(), {
    label: "Type",
    widget: "select",
  }),
  to: ui(z.string().optional(), { label: "Link", widget: "url" }),
  tone: ui(toneEnum(TONES).optional(), {
    label: "Tone",
    widget: "select",
  }),
  detail: ui(blockTextSchema().optional(), { label: "Detail", widget: "text" }),
  currency: ui(z.string().optional(), { label: "Currency", advanced: true }),
  unit: ui(z.enum(MONEY_UNITS).optional(), {
    label: "Amount unit",
    advanced: true,
  }),
  copy: ui(z.boolean().optional(), { label: "Copy button", widget: "switch" }),
  copyValue: ui(z.string().optional(), {
    label: "Copied text",
    advanced: true,
  }),
}) satisfies BlockOptionsFor<KeyValueListItem>;

/** The options `KeyValueList` accepts. */
export const KeyValueListSchema = z.object({
  title: ui(
    z.string().optional().describe("Small heading at the top of the card."),
    {
      label: "Title",
      group: "content",
    },
  ),
  items: ui(
    z.array(KeyValueListItemSchema).optional().describe("The rows, in order."),
    { label: "Rows", group: "content" },
  ),
  card: blockCardOption(KEY_VALUE_LIST_DEFAULTS.card),
  dense: ui(z.boolean().optional().describe("Rows closer together."), {
    label: "Dense",
    group: "appearance",
    widget: "switch",
  }),
  columns: ui(
    z
      .number()
      .int()
      .min(1)
      .max(3)
      .default(KEY_VALUE_LIST_DEFAULTS.columns)
      .describe("How many columns once the list is wide enough."),
    { label: "Columns", group: "layout", widget: "number", min: 1, max: 3 },
  ),
  currency: ui(
    z
      .string()
      .optional()
      .describe(
        "The currency of amounts, as a three-letter code such as EUR. Defaults to the project's currency.",
      ),
    { label: "Currency", group: "appearance" },
  ),
  unit: blockMoneyUnitOption(),
  ...blockItemsSourceOptions(),
}) satisfies BlockOptionsFor<KeyValueListProps>;

const KEY_VALUE_LIST_SAMPLE_BODY: BlockSample = {
  options: {
    title: "Subscription",
    card: true,
    currency: "EUR",
    items: [
      { label: "Plan", value: "Business", detail: "5 seats included" },
      { label: "Status", value: "Past due", type: "status", tone: "error" },
      { label: "Seats used", value: "5 of 5", tone: "warning" },
      {
        label: "Next invoice",
        value: 58800,
        type: "money",
        detail: "due in 4 days",
      },
      { label: "Renews", value: "2027-01-01", type: "date" },
      {
        label: "Billing portal",
        value: "Open portal",
        type: "link",
        to: "#",
      },
      {
        label: "Customer ID",
        value: "cus_Q8f2K91xZ",
        type: "mono",
        copy: true,
      },
    ],
  },
};

RegisterBlockType({
  type: "KeyValueList",
  componentName: KEY_VALUE_LIST_COMPONENT_NAME,
  schema: KeyValueListSchema,
  meta: {
    name: "Key / value list",
    icon: KEY_VALUE_LIST_ICON,
    description: "Label and value rows, each value drawn by its type.",
    group: "content",
    level: "molecule",
    madeOf: ["card", "status", "button"],
  },
  sample: {
    ...KEY_VALUE_LIST_SAMPLE_BODY,
    label: "Rows",
    variants: [
      {
        ...KEY_VALUE_LIST_SAMPLE_BODY,
        id: "dense",
        label: "Dense",
        options: { ...KEY_VALUE_LIST_SAMPLE_BODY.options, dense: true },
      },
      {
        id: "empty",
        label: "Empty",
        options: {
          title: "Subscription",
          items: [],
          empty: {
            title: "No subscription yet",
            description: "Facts about the plan appear here once one is chosen.",
          },
        },
      },
    ],
  },
});
