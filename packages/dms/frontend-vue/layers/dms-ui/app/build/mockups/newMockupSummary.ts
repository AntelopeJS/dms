import { isMockupName } from "../utils/mockupCard";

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

function withoutAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function slugOf(text: string): string {
  return text
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_FOLDER_STEM_LENGTH)
    .replace(/-+$/, "");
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
    slugOf(withoutAccents(title).toLowerCase()) || FALLBACK_FOLDER_STEM;
  return isMockupName(stem) ? stem : `${stem}-2`;
}

function extensionOf(name: string): string {
  return name.slice(name.lastIndexOf(".") + 1).toLowerCase();
}

/** The files counted by what they are, from the extension of each name. */
export function countFiles(files: readonly { name: string }[]): FileCounts {
  const counts: FileCounts = { images: 0, pdfs: 0, others: 0 };
  for (const { name } of files) {
    const extension = name.includes(".") ? extensionOf(name) : "";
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

function escaped(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether `description` holds one of `pageWords` as a whole word, in any case. */
function namesAPage(
  description: string,
  pageWords: readonly string[],
): boolean {
  if (pageWords.length === 0) return false;
  const alternatives = pageWords.map(escaped).join("|");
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
