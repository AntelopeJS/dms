import { z } from "zod";

const MAX_PHRASES = 20;
const MAX_VALUE_LENGTH = 200;

/**
 * One phrase of a version's summary as words any viewer puts in its own
 * language: what kind of change, and the values it names.
 */
const summaryPhraseSchema = z.object({
  kind: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  values: z
    .record(
      z.string().regex(/^[a-z][a-zA-Z0-9_]{0,63}$/),
      z.union([z.string().max(MAX_VALUE_LENGTH), z.number()]),
    )
    .optional(),
});

/** A version's summary as phrases: at most 20. */
export const summaryPhrasesSchema = z
  .array(summaryPhraseSchema)
  .max(MAX_PHRASES);

export type SummaryPhrase = z.infer<typeof summaryPhraseSchema>;

/** A summary as the English text the AI tools and older viewers read, and as the phrases a viewer puts in its own language. */
export interface DescribedSummary {
  summary: string;
  phrases: SummaryPhrase[];
}

/** How many page names a summary lists before it counts the rest. */
const NAMES_LISTED = 3;
const SUMMARY_SEPARATOR = " · ";
const ELLIPSIS = "…";

function one(
  summary: string,
  kind: string,
  values?: Record<string, string | number>,
): DescribedSummary {
  return { summary, phrases: [{ kind, ...(values && { values }) }] };
}

function clipped(text: string): string {
  return text.length > MAX_VALUE_LENGTH
    ? `${text.slice(0, MAX_VALUE_LENGTH - ELLIPSIS.length)}${ELLIPSIS}`
    : text;
}

function pageNames(
  label: string,
  kind: string,
  names: readonly string[],
): DescribedSummary | undefined {
  if (!names.length) return undefined;
  const shown = names.slice(0, NAMES_LISTED).join(", ");
  const count = Math.max(names.length - NAMES_LISTED, 0);
  return one(
    `${label} ${shown}${count > 0 ? ` and ${count} more` : ""}`,
    kind,
    { names: clipped(shown), count },
  );
}

/**
 * The phrases the backend writes, each with its English text, so a version's
 * `summary` and its `phrases` come from one place. A viewer keeps a locale
 * key per kind under `dms.mockup.history_phrase`.
 */
export const BACKEND_PHRASES = {
  created: (pages: number) =>
    one(`Created with ${pages} ${pages === 1 ? "page" : "pages"}`, "created", {
      count: pages,
    }),
  pagesAdded: (names: readonly string[]) =>
    pageNames("Added", "pages_added", names),
  pagesChanged: (names: readonly string[]) =>
    pageNames("Changed", "pages_changed", names),
  pagesRemoved: (names: readonly string[]) =>
    pageNames("Removed", "pages_removed", names),
  settings: () => one("Changed mockup settings", "settings"),
  reordered: () => one("Reordered pages", "reordered"),
  unchanged: () => one("No page changes", "unchanged"),
  restored: (seq: number) =>
    one(`Restored version ${seq}`, "restored", { number: seq }),
  firstState: () => one("First recorded state", "first_state"),
  outsideChange: () => one("Changed outside the editor", "outside_change"),
  copied: (name: string) =>
    one(`Copied from ${name}`, "copied", { name: clipped(name) }),
  createdBlank: () => one("Created blank", "created_blank"),
  synced: (page: string) =>
    one(`Synced ${page} from the build`, "synced", { page: clipped(page) }),
  compositionCreated: (name: string) =>
    one(`Created ${name}`, "composition_created", { name: clipped(name) }),
  compositionChanged: (name: string) =>
    one(`Changed ${name}`, "composition_changed", { name: clipped(name) }),
  designChanged: (name: string) =>
    one(`Changed the design system ${name}`, "design_changed", {
      name: clipped(name),
    }),
  builtPagesAdded: () =>
    one("Added the pages the project has built", "built_pages_added"),
};

/** The parts joined as one summary: their texts with " · " between, their phrases in order. */
export function joinSummaries(
  parts: ReadonlyArray<DescribedSummary | undefined>,
): DescribedSummary {
  const present = parts.flatMap((part) => part ?? []);
  return {
    summary: present.map(({ summary }) => summary).join(SUMMARY_SEPARATOR),
    phrases: present.flatMap(({ phrases }) => phrases),
  };
}
