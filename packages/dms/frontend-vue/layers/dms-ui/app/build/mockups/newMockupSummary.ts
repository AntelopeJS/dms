import { escapeRegExp } from "../composables/form/formEntryContext";
import { isMockupName } from "../utils/mockupCard";
import { connectionId } from "./database/connectUrl";
import { extensionOf } from "./references";

/** The longest folder name the backend makes from a title, before a number is added. */
export const MAX_FOLDER_STEM_LENGTH = 48;
/** The folder name of a title that holds no letter or digit. */
export const FALLBACK_FOLDER_STEM = "mockup";

/**
 * A description under this many words is a tip's cause: the proposed title
 * keeps up to six words of its first phrase, so a description this short adds
 * little the title does not already say, and the assistant has to guess the
 * rest.
 */
export const SHORT_DESCRIPTION_WORDS = 12;

const IMAGE_EXTENSIONS: readonly string[] = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
];
const PDF_EXTENSION = "pdf";

/** What the New mockup form holds, as far as the summary reads it. */
export interface NewMockupForm {
  /** The title as it stands: the one typed, else the one proposed from the description. */
  title: string;
  description: string;
  files: readonly { name: string }[];
  /** The database chosen, with its table count when the form knows it. */
  database?: { connection: string; tables?: number };
  /** The DMS assistant is connected in this tab. */
  hasAssistant: boolean;
  /** The words of this locale that name a page, as the `page_words` text lists them. */
  pageWords: readonly string[];
}

/** The attached files, counted by what they are. */
export interface FileCounts {
  images: number;
  pdfs: number;
  others: number;
}

/** What the mockup is drawn from: the words of the description and the files by type. */
export interface DrawnFrom extends FileCounts {
  words: number;
}

/** Where the mockup's data comes from. */
export type SummaryData =
  | { kind: "none" }
  | { kind: "connection"; connection: string; tables?: number };

/** Who draws the mockup. */
export type Drawer = "assistant" | "own_agent";

/** The steps of "What happens next", named by their text key suffix. */
export type NextStep = `${Drawer}_${1 | 2 | 3}`;

/** The tip the summary gives, when the description could say more. */
export type SummaryTip = "short" | "no_page";

/** What the New mockup page shows of what it will get. */
export interface NewMockupSummary {
  /** The mockup's name as its title says it; undefined while the title is blank. */
  name: string | undefined;
  /**
   * `mockups/<name>/`, or undefined while the title is blank. The page cannot
   * know which folders exist, so a number is added when this one is taken.
   */
  folder: string | undefined;
  drawnFrom: DrawnFrom;
  data: SummaryData;
  drawnBy: Drawer;
  next: readonly NextStep[];
  tip: SummaryTip | undefined;
}

/**
 * The folder name the backend gives `title`: its accents dropped, lower case,
 * a run of other characters made one dash and cut at
 * {@link MAX_FOLDER_STEM_LENGTH}; {@link FALLBACK_FOLDER_STEM} for a title with
 * no letter or digit, and the stem with `-2` when the stem is a name the
 * mockup API answers on its own (the first free name the backend finds).
 */
export function folderNameOf(title: string): string {
  const stem =
    connectionId(title).slice(0, MAX_FOLDER_STEM_LENGTH).replace(/-+$/, "") ||
    FALLBACK_FOLDER_STEM;
  return isMockupName(stem) ? stem : `${stem}-2`;
}

/** The files counted by what they are, from the extension of each name. */
export function countFiles(files: readonly { name: string }[]): FileCounts {
  const counts: FileCounts = { images: 0, pdfs: 0, others: 0 };
  for (const { name } of files) {
    const extension = extensionOf(name);
    if (IMAGE_EXTENSIONS.includes(extension)) counts.images += 1;
    else if (extension === PDF_EXTENSION) counts.pdfs += 1;
    else counts.others += 1;
  }
  return counts;
}

/** The words of `text`, split on whitespace. */
export function wordsOf(text: string): string[] {
  return text.split(/\s+/u).filter(Boolean);
}

/** Whether `description` holds one of `pageWords` as a whole word, in any case. */
function namesAPage(
  description: string,
  pageWords: readonly string[],
): boolean {
  if (pageWords.length === 0) return false;
  const alternatives = pageWords.map(escapeRegExp).join("|");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(description);
}

function tipOf(
  description: string,
  words: number,
  pageWords: readonly string[],
): SummaryTip | undefined {
  if (words < SHORT_DESCRIPTION_WORDS) return "short";
  return namesAPage(description, pageWords) ? undefined : "no_page";
}

const NEXT_STEPS: Record<Drawer, readonly NextStep[]> = {
  assistant: ["assistant_1", "assistant_2", "assistant_3"],
  own_agent: ["own_agent_1", "own_agent_2", "own_agent_3"],
};

/**
 * What the New mockup page shows of what it will get, computed from the form
 * alone: no request, no AI.
 */
export function summarizeNewMockup(form: NewMockupForm): NewMockupSummary {
  const name = form.title.trim();
  const words = wordsOf(form.description).length;
  const drawnBy: Drawer = form.hasAssistant ? "assistant" : "own_agent";
  const { database } = form;
  return {
    name: name === "" ? undefined : name,
    folder: name === "" ? undefined : `mockups/${folderNameOf(name)}/`,
    drawnFrom: { words, ...countFiles(form.files) },
    data: database
      ? {
          kind: "connection",
          connection: database.connection,
          ...(database.tables !== undefined && { tables: database.tables }),
        }
      : { kind: "none" },
    drawnBy,
    next: NEXT_STEPS[drawnBy],
    tip: tipOf(form.description, words, form.pageWords),
  };
}

/** Whether the file is an image, from the extension of its name. */
export function isImageFile({ name }: { name: string }): boolean {
  return IMAGE_EXTENSIONS.includes(extensionOf(name));
}

/** The database part of the request: none, a new one not ready, or what was read of the ticked tables of the chosen one. */
export type ReceivedDatabase =
  | { kind: "none" }
  | { kind: "waiting" }
  | { kind: "reading" }
  | { kind: "failed" }
  | { kind: "read"; tables: number };

/** What "What the AI will receive" reads of the form. */
export interface ReceivedForm {
  title: string;
  description: string;
  files: readonly { name: string }[];
  database: ReceivedDatabase;
}

/** The parts of the request "What the AI will receive" lists, by their text key suffix. */
export type ReceivedPart = "title" | "request" | "files" | "database";

/** What a part of the request holds now, by its text key suffix. */
export type ReceivedStatus =
  | "ready"
  | "missing"
  | "short"
  | "none"
  | "waiting"
  | "reading"
  | "not_read"
  | "no_table";

const DATABASE_STATUS: Record<
  Exclude<ReceivedDatabase["kind"], "read">,
  ReceivedStatus
> = {
  none: "none",
  waiting: "waiting",
  reading: "reading",
  failed: "not_read",
};

function requestStatus(description: string): ReceivedStatus {
  const words = wordsOf(description).length;
  if (words === 0) return "missing";
  return words < SHORT_DESCRIPTION_WORDS ? "short" : "ready";
}

function databaseStatus(database: ReceivedDatabase): ReceivedStatus {
  if (database.kind !== "read") return DATABASE_STATUS[database.kind];
  return database.tables > 0 ? "ready" : "no_table";
}

/**
 * Each part of the request the AI will receive and what it holds now, from
 * the form alone: the title, the request (`short` under
 * {@link SHORT_DESCRIPTION_WORDS} words), the files and the database.
 */
export function receivedChecks(
  form: ReceivedForm,
): { part: ReceivedPart; status: ReceivedStatus }[] {
  return [
    { part: "title", status: form.title.trim() === "" ? "missing" : "ready" },
    { part: "request", status: requestStatus(form.description) },
    { part: "files", status: form.files.length > 0 ? "ready" : "none" },
    { part: "database", status: databaseStatus(form.database) },
  ];
}

const CSV_DELIMITERS = [",", ";", "\t"] as const;

/** The records of a CSV text, each as its cells; quotes hold delimiters, line breaks and doubled quotes. */
function csvRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let isQuoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (isQuoted) {
      if (char === '"' && text[at + 1] === '"') {
        cell += char;
        at += 1;
      } else if (char === '"') isQuoted = false;
      else cell += char;
    } else if (char === '"') isQuoted = true;
    else if (char === delimiter) {
      record.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[at + 1] === "\n") at += 1;
      records.push([...record, cell]);
      record = [];
      cell = "";
    } else cell += char;
  }
  records.push([...record, cell]);
  return records.filter((cells) => cells.some((value) => value !== ""));
}

/** How many rows and columns a CSV text holds. */
export interface CsvDimensions {
  rows: number;
  columns: number;
}

/**
 * How many rows and columns a CSV text holds: its first record is the header
 * and gives the columns, the others are the rows. The delimiter is the one of
 * `,`, `;` and tab its first line holds most of.
 */
export function csvDimensions(text: string): CsvDimensions {
  const [firstLine = ""] = text.split(/\r?\n/, 1);
  const delimiter = CSV_DELIMITERS.reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length
      ? candidate
      : best,
  );
  const [header, ...rows] = csvRecords(text, delimiter);
  return { rows: rows.length, columns: header?.length ?? 0 };
}

/** What "What the AI will receive" counts, in the order it asks for them. */
export type ReadinessPart =
  | "title"
  | "request"
  | "images"
  | "documents"
  | "database";

/** How far the request goes, by the text key suffix of its heading. */
export type ReadinessLevel = "complete" | "enough" | "incomplete";

/** How many parts ready make a request very complete. */
export const COMPLETE_PARTS = 4;
/** How many parts ready, the title among them, make a request enough to start. */
export const ENOUGH_PARTS = 2;

/** What the ring of "What the AI will receive" shows. */
export interface ReceivedReadiness {
  parts: { part: ReadinessPart; isReady: boolean; count?: number }[];
  /** How many of `parts` are ready. */
  ready: number;
  level: ReadinessLevel;
  /** The first part that is not ready, which the column asks for next; undefined once every one is. */
  next: ReadinessPart | undefined;
}

/**
 * How ready the request is, from the form alone: the title, a detailed
 * request ({@link receivedChecks}' `ready`), at least one image, at least one
 * document, and a database whose ticked tables were read. A request without a
 * title is `incomplete` whatever else it holds, since Create needs one.
 */
export function receivedReadiness(form: ReceivedForm): ReceivedReadiness {
  const checks = receivedChecks(form);
  const isReady = (part: ReceivedPart) =>
    checks.some((check) => check.part === part && check.status === "ready");
  const images = form.files.filter(isImageFile).length;
  const documents = form.files.length - images;
  const parts: ReceivedReadiness["parts"] = [
    { part: "title", isReady: isReady("title") },
    { part: "request", isReady: isReady("request") },
    { part: "images", isReady: images > 0, count: images },
    { part: "documents", isReady: documents > 0, count: documents },
    { part: "database", isReady: isReady("database") },
  ];
  const ready = parts.filter((part) => part.isReady).length;
  let level: ReadinessLevel = "incomplete";
  if (isReady("title") && ready >= COMPLETE_PARTS) level = "complete";
  else if (isReady("title") && ready >= ENOUGH_PARTS) level = "enough";
  return {
    parts,
    ready,
    level,
    next: parts.find((part) => !part.isReady)?.part,
  };
}
