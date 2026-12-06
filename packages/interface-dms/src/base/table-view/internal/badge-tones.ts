import { z } from "zod";

/** A select item as the rule reads it: `FormComponents.SelectOption` fits. */
interface ToneSource {
  value: string | number;
  textColor?: string;
  iconColor?: string;
}

/**
 * The part of a column the rule reads, as plain data: the items of a select
 * that lists them (none for a non-select column and for a select reading
 * `itemsFrom`, which the DMS tones itself) and the serialized display.
 *
 * @internal
 */
export interface BadgeColumn {
  items?: readonly ToneSource[];
  display?: { type: string; options?: object };
}

const STATUS_PILL_DISPLAY_ID = "status_pill";

/** What the rule reads of a status pill's options; a malformed one reads as left out. */
const statusPillOptions = z.object({
  toneField: z.string().optional().catch(undefined),
  tones: z.record(z.string(), z.string()).optional().catch(undefined),
  liveValues: z.array(z.string()).optional().catch(undefined),
});

/** The options of a select data type as the rule gets them, before it reads them. */
interface SelectOptionsSource {
  items?: unknown;
  itemsFrom?: unknown;
}

/** The items a select lists itself; one reading its `itemsFrom` lists none. */
const listedSelectOptions = z.object({
  itemsFrom: z.undefined().optional(),
  items: z.array(
    z.object({
      value: z.union([z.string(), z.number()]),
      textColor: z.string().optional(),
      iconColor: z.string().optional(),
    }),
  ),
});

/**
 * The items a select lists itself, read off its options: none for a select
 * reading its `itemsFrom` (the DMS tones those itself), and none for options
 * that are not a select's.
 *
 * @internal
 */
export function listedSelectItems(
  options: SelectOptionsSource | undefined,
): BadgeColumn["items"] {
  const read = listedSelectOptions.safeParse(options);
  return read.success ? read.data.items : undefined;
}

function itemTone(item: ToneSource): string | undefined {
  return item.textColor || item.iconColor || undefined;
}

function untonedStatusPillValues(
  items: readonly ToneSource[],
  display: NonNullable<BadgeColumn["display"]>,
): string[] {
  const read = statusPillOptions.safeParse(display.options);
  const {
    toneField,
    tones = {},
    liveValues = [],
  } = read.success ? read.data : {};
  if (toneField) return [];
  const itemToneOf = new Map(
    items.map((item) => [String(item.value), itemTone(item)]),
  );
  const declared = new Set([
    ...itemToneOf.keys(),
    ...Object.keys(tones),
    ...liveValues,
  ]);
  return [...declared].filter(
    (value) => !tones[value] && itemToneOf.get(value) === undefined,
  );
}

/**
 * The declared values of a column drawn as a status badge that have no tone:
 * the values of a `status_pill` display (its select items, its `tones` keys
 * and its `liveValues`) that neither `tones` nor their select item tones, or
 * the items of a select with no display that tones some of its items, which
 * the frontend draws as a status pill. A pill whose `toneField` is set takes
 * its tone from each row, so none of its values is untoned.
 *
 * @internal
 */
export function untonedBadgeValues(column: BadgeColumn): string[] {
  const { items = [], display } = column;
  if (display) {
    return display.type === STATUS_PILL_DISPLAY_ID
      ? untonedStatusPillValues(items, display)
      : [];
  }
  if (!items.some((item) => itemTone(item) !== undefined)) return [];
  return items
    .filter((item) => itemTone(item) === undefined)
    .map((item) => String(item.value));
}

/**
 * What a refusal says of the values {@link untonedBadgeValues} returned,
 * after the name of the column: that it draws a status badge, which values
 * lack a tone and where to give one.
 *
 * @internal
 */
export function untonedBadgeText(values: readonly string[]): string {
  const quoted = values.map((value) => `"${value}"`).join(", ");
  const [subject, verb, pronoun] =
    values.length === 1
      ? [`its value ${quoted}`, "has", "it one"]
      : [`its values ${quoted}`, "have", "each one"];
  return `draws a status badge, but ${subject} ${verb} no tone: give ${pronoun} in the status pill's tones or as the select item's textColor`;
}
