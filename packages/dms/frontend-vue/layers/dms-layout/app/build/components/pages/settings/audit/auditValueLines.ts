import { formatDate } from "#dms-core/app/utils/formatter";
import { isObject, isString } from "#dms-core/app/utils/type-check";

/** A value the audit trail recorded, as JSON. */
export type AuditJsonValue =
  | string
  | number
  | boolean
  | null
  | AuditJsonValue[]
  | { [key: string]: AuditJsonValue };

/** How a recorded value is written: texts by language, a date, a day with no time, or never recorded. */
export type AuditValueKind = "localized" | "date" | "day" | "secret";

/** One changed field of an audit event, as the audit log's row carries it. */
export interface AuditEventChange {
  field: string;
  before?: AuditJsonValue;
  after?: AuditJsonValue;
  kind?: AuditValueKind;
}

/**
 * One line of a changed field in the drawer: the value before and after the
 * write, each left out when the event holds none, and the language it is
 * written in when the line is one language of a localized field.
 */
export interface AuditValueLine {
  language?: string;
  before?: string;
  after?: string;
}

const NO_VALUE = "—";

const DAY_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "2-digit",
  timeZone: "UTC",
};

type Texts = Record<string, AuditJsonValue>;

function textsOf(value: AuditJsonValue | undefined): Texts {
  return isObject(value) && value !== null && !Array.isArray(value)
    ? value
    : {};
}

function baseOf(language: string): string {
  return language.split("-")[0] ?? language;
}

/** The language of `languages` a reader of `locale` reads first: theirs, its base, a sibling, else the first. */
function readerLanguage(
  languages: string[],
  locale: string,
): string | undefined {
  const base = baseOf(locale);
  return (
    languages.find((language) => language === locale) ??
    languages.find((language) => language === base) ??
    languages.find((language) => baseOf(language) === base) ??
    languages[0]
  );
}

function written(
  value: AuditJsonValue | undefined,
  kind: AuditValueKind | undefined,
  locale: string,
): string {
  if (value === undefined || value === null || value === "") return NO_VALUE;
  const plain = isString(value) ? value : JSON.stringify(value);
  if (kind !== "date" && kind !== "day") return plain;
  const format = kind === "day" ? DAY_FORMAT : undefined;
  return formatDate(value, locale, format) ?? plain;
}

function localizedLines(
  change: AuditEventChange,
  locale: string,
): AuditValueLine[] {
  const hasBefore = change.before !== undefined;
  const hasAfter = change.after !== undefined;
  const before = textsOf(change.before);
  const after = textsOf(change.after);
  const languages = [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ];
  const changed = hasAfter
    ? languages.filter((language) => before[language] !== after[language])
    : [];
  const shown =
    changed.length > 1
      ? changed
      : [changed[0] ?? readerLanguage(languages, locale)].filter(isString);
  const tagged =
    shown.length > 1 ||
    shown.some((language) => baseOf(language) !== baseOf(locale));
  return shown.map((language) => {
    const line: AuditValueLine = {};
    if (tagged) line.language = language;
    if (hasBefore) line.before = written(before[language], undefined, locale);
    if (hasAfter) line.after = written(after[language], undefined, locale);
    return line;
  });
}

/**
 * The lines the drawer shows for `change`, read in `locale`: none for a
 * field whose value is never recorded or was not recorded; one per changed
 * language for a localized field where several changed, else its text in
 * the reader's language; a date as the dashboard writes it; a day with no
 * time as the day stored, in every time zone.
 */
export function auditValueLines(
  change: AuditEventChange,
  locale: string,
): AuditValueLine[] {
  if (change.kind === "secret") return [];
  if (change.before === undefined && change.after === undefined) return [];
  if (change.kind === "localized") return localizedLines(change, locale);
  const line: AuditValueLine = {};
  if (change.before !== undefined) {
    line.before = written(change.before, change.kind, locale);
  }
  if (change.after !== undefined) {
    line.after = written(change.after, change.kind, locale);
  }
  return [line];
}
