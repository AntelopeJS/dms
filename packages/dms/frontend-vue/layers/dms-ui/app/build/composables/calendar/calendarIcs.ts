import type { CalendarOccurrence } from "./calendarModel";
import { addDays, parseDayKey } from "./calendarTime";

const LINE_BREAK = "\r\n";
const MAX_LINE_OCTETS = 75;
const PRODUCT_ID = "-//AntelopeJS//DMS Calendar//EN";
const UID_DOMAIN = "dms-calendar";
const TAG_PATTERN = /<[^<>]*>/g;
const LINE_END_PATTERN = /<br[^<>]*>|<\/(?:p|div|li|h[1-6])>/gi;
const ENTITY_PATTERN = /&(#x[\da-f]+|#\d+|[a-z]+);/gi;
const LAST_CODE_POINT = 0x10ffff;
const NAMED_ENTITIES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00A0"],
]);

/** HTML entities as the characters they stand for (`&amp;` is "&", `&#233;` is "é"). */
export function decodeEntities(text: string): string {
  return text.replace(ENTITY_PATTERN, (entity, name: string) => {
    const lower = name.toLowerCase();
    if (!lower.startsWith("#")) return NAMED_ENTITIES.get(lower) ?? entity;
    const code = Number(lower.replace("#x", "0x").replace("#", ""));
    return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : entity;
  });
}
const ICS_MIME = "text/calendar;charset=utf-8";
const PAD = 2;
const YEAR_PAD = 4;

const STATUS_OF = new Map<string, string>([
  ["confirmed", "CONFIRMED"],
  ["tentative", "TENTATIVE"],
  ["cancelled", "CANCELLED"],
]);

/** Text as a property value: backslashes, semicolons, commas and line breaks escaped. */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n?|\n/g, "\\n");
}

/** A line folded at 75 octets, the rest on lines starting with a space. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const charSize = encoder.encode(char).length;
    const limit = parts.length ? MAX_LINE_OCTETS - 1 : MAX_LINE_OCTETS;
    if (size + charSize > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += charSize;
  }
  parts.push(current);
  return parts.join(`${LINE_BREAK} `);
}

const pad = (value: number, length = PAD) =>
  String(value).padStart(length, "0");

/** An instant as `YYYYMMDDTHHMMSSZ`. */
export function icsInstant(epoch: number): string {
  const date = new Date(epoch);
  return (
    `${pad(date.getUTCFullYear(), YEAR_PAD)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** A day key as `YYYYMMDD`. */
export function icsDate(key: string): string {
  const { year, month, day } = parseDayKey(key);
  return `${pad(year, YEAR_PAD)}${pad(month)}${pad(day)}`;
}

/** What an export writes besides the occurrences. */
export interface CalendarIcsOptions {
  /** The calendar's name (`X-WR-CALNAME`). */
  name?: string;
  /** When the file is written (`DTSTAMP`). */
  now: number;
  /** A category's label, written as the event's category. */
  categoryLabel?: (occurrence: CalendarOccurrence) => string | undefined;
}

function occurrenceLines(
  occurrence: CalendarOccurrence,
  options: CalendarIcsOptions,
): string[] {
  const { event } = occurrence;
  const lines = [
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(occurrence.key)}@${UID_DOMAIN}`,
    `DTSTAMP:${icsInstant(options.now)}`,
  ];
  if (occurrence.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${icsDate(occurrence.startDay)}`);
    lines.push(`DTEND;VALUE=DATE:${icsDate(addDays(occurrence.endDay, 1))}`);
  } else {
    lines.push(`DTSTART:${icsInstant(occurrence.start)}`);
    lines.push(`DTEND:${icsInstant(occurrence.end)}`);
  }
  lines.push(`SUMMARY:${escapeIcsText(event.title ?? "")}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  const description = decodeEntities(
    event.description
      ?.replace(LINE_END_PATTERN, "\n")
      .replace(TAG_PATTERN, "") ?? "",
  ).trim();
  if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  const category = options.categoryLabel?.(occurrence);
  if (category) lines.push(`CATEGORIES:${escapeIcsText(category)}`);
  const status = event.status ? STATUS_OF.get(event.status) : undefined;
  if (status) lines.push(`STATUS:${status}`);
  lines.push("END:VEVENT");
  return lines;
}

/** The occurrences as the text of an `.ics` file. */
export function buildCalendarIcs(
  occurrences: CalendarOccurrence[],
  options: CalendarIcsOptions,
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODUCT_ID}`,
    "CALSCALE:GREGORIAN",
    ...(options.name ? [`X-WR-CALNAME:${escapeIcsText(options.name)}`] : []),
    ...occurrences.flatMap((occurrence) =>
      occurrenceLines(occurrence, options),
    ),
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join(LINE_BREAK) + LINE_BREAK;
}

/** A file name for the export of a range ("calendar-2026-10-19-2026-10-25.ics"). */
export function calendarIcsFileName(
  name: string,
  from: string,
  to: string,
): string {
  const base =
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "calendar";
  return `${base}-${from}-${to}.ics`;
}

/** Hands the browser the text as a file to save. */
export function downloadCalendarIcs(text: string, fileName: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(new Blob([text], { type: ICS_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** What an export of the range writes. */
export interface CalendarIcsExport {
  /** The calendar's title; "calendar" when it has none. */
  name: string;
  range: { from: string; to: string };
  categoryLabel: (occurrence: CalendarOccurrence) => string | undefined;
}

/** Downloads the occurrences shown as `<name>-<from>-<to>.ics`. */
export function exportCalendarIcs(
  occurrences: CalendarOccurrence[],
  target: CalendarIcsExport,
): void {
  const name = target.name || "calendar";
  const text = buildCalendarIcs(occurrences, {
    name,
    now: Date.now(),
    categoryLabel: target.categoryLabel,
  });
  downloadCalendarIcs(
    text,
    calendarIcsFileName(name, target.range.from, target.range.to),
  );
}
