import type { NamedValue } from "vue-i18n";

import type { AgendaEventContent } from "../../../types/full-agenda.generated";
import type { AgendaOccurrence, AgendaOccurrenceState } from "./agendaModel";

/** How a chip is laid out: a block of a time grid, a bar over days, a dot and a time. */
export type AgendaChipLayout = "block" | "bar" | "dot";

/** The chip's paint as the custom properties its classes read. */
export type ChipPaintVars = Record<
  "--agenda-tint" | "--agenda-bar" | "--agenda-ink",
  string
>;

/** The chip's paint as custom properties its classes read. */
export function chipPaintVars(occurrence: AgendaOccurrence): ChipPaintVars {
  const { paint } = occurrence;
  return {
    "--agenda-tint": paint.background,
    "--agenda-bar": paint.bar,
    "--agenda-ink": paint.text,
  };
}

const STYLE_CLASSES = {
  soft: "bg-(--agenda-tint) text-(--agenda-ink) hover:bg-(--agenda-tint)",
  dashed:
    "bg-(--agenda-tint) text-(--agenda-ink) hover:bg-(--agenda-tint) outline-1 -outline-offset-1 outline-dashed outline-(--agenda-bar)",
} as const;

const STATE_CLASSES: Record<AgendaOccurrenceState, string> = {
  staged: "ring-2 ring-inset ring-(--ui-primary)",
  saving: "opacity-75",
  conflict: "outline-2 outline-offset-1 outline-(--ui-warning)",
};

/** The icon beside the title for a save state. */
export const STATE_ICONS: Record<AgendaOccurrenceState, string> = {
  staged: "i-ph-circle-dashed",
  saving: "i-ph-circle-notch",
  conflict: "i-ph-arrows-clockwise",
};

/** The lines a block can show under its title, in the order they stack. */
export type BlockLine =
  "time" | "subtitle" | "location" | "description" | "badges";

const BLOCK_METRICS = { padding: 8, line: 15, gap: 2 };
const BADGE_ROW_HEIGHT = 24;
const DESCRIPTION_LINES = 2;
const FIT_TOLERANCE = 0.5;

/**
 * The lines of a block that fit whole in its height, in their order.
 * The title line always shows and is not listed.
 * A line that does not fit ends the list: a lower line never shows while a
 * higher one is cut, and no line shows cut in half.
 */
export function blockLinesThatFit(
  height: number,
  wanted: readonly BlockLine[],
): BlockLine[] {
  const { padding, line, gap } = BLOCK_METRICS;
  let used = padding + line;
  const fitting: BlockLine[] = [];
  for (const kind of wanted) {
    const own =
      kind === "badges"
        ? BADGE_ROW_HEIGHT
        : kind === "description"
          ? line * DESCRIPTION_LINES
          : line;
    used += gap + own;
    if (used > height + FIT_TOLERANCE) break;
    fitting.push(kind);
  }
  return fitting;
}

/** The classes of a chip: its style, then status, muting and save state over it. */
export function chipClasses(
  occurrence: AgendaOccurrence,
  layout: AgendaChipLayout,
): string[] {
  const { event } = occurrence;
  const style = event.status === "tentative" ? "dashed" : "soft";
  const classes = [
    layout === "dot"
      ? "text-default hover:bg-(--agenda-tint)"
      : STYLE_CLASSES[style],
  ];
  if (event.status === "cancelled") classes.push("line-through opacity-60");
  if (event.muted) classes.push("opacity-55 saturate-50");
  if (occurrence.state) classes.push(STATE_CLASSES[occurrence.state]);
  return classes;
}

/**
 * The classes of a day of the year planner an occurrence covers: the
 * occurrence's colour, a tint and a dashed edge for a tentative one, muting
 * for a cancelled one, and its save state.
 */
export function yearCellClasses(occurrence: AgendaOccurrence): string[] {
  const { event } = occurrence;
  const classes = [
    event.status === "tentative"
      ? STYLE_CLASSES.dashed
      : "bg-(--agenda-bar) text-inverted hover:bg-(--agenda-bar)",
  ];
  if (event.status === "cancelled") classes.push("opacity-60");
  if (event.muted) classes.push("opacity-55 saturate-50");
  if (occurrence.state) classes.push(STATE_CLASSES[occurrence.state]);
  return classes;
}

/** Text of an HTML description, for a tooltip or a one-line preview. */
export function plainText(html: string | undefined): string {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** What the chip shows, `eventContent` merged over its defaults. */
export type ResolvedEventContent = Required<AgendaEventContent>;

export function resolveEventContent(
  content: AgendaEventContent | undefined,
): ResolvedEventContent {
  return {
    time: true,
    subtitle: true,
    location: true,
    icon: true,
    badges: true,
    avatar: true,
    description: false,
    ...content,
  };
}

type Translate = (key: string, params?: NamedValue) => string;

/**
 * What a chip's accessible name adds to the agenda's description of the
 * event (`ctx.describe`: title, time, calendar, save state): its status.
 */
export function chipLabelExtras(
  occurrence: AgendaOccurrence,
  t: Translate,
): string[] {
  const { status } = occurrence.event;
  if (status === "tentative") return [t("dms.agenda.grid.tentative")];
  if (status === "cancelled") return [t("dms.agenda.grid.cancelled")];
  return [];
}

/** The corners of a chip, by layout. */
export const CHIP_ROUNDED: Record<AgendaChipLayout, string> = {
  block: "rounded-md",
  bar: "rounded-md",
  dot: "rounded-md",
};

/** How a chip lays out its lines, by layout. */
export const CHIP_LAYOUT_CLASSES: Record<AgendaChipLayout, string> = {
  block:
    "flex-col items-stretch gap-0.5 px-1.5 py-1 text-xs leading-tight w-full",
  bar: "items-center gap-1 px-1.5 text-xs leading-none w-full",
  dot: "items-center gap-1.5 px-1 text-xs leading-none w-full",
};
