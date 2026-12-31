import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { JsonObject } from "./model";
import {
  BACKEND_PHRASES,
  type DescribedSummary,
  joinSummaries,
  type SummaryPhrase,
} from "./summary-phrases";

interface PageCounts {
  added: number;
  changed: number;
  removed: number;
}

interface PageEntry {
  id: string;
  name: string;
  page: unknown;
}

function pagesOf(spec: JsonObject): PageEntry[] {
  const { pages } = spec;
  if (!Array.isArray(pages)) return [];
  return pages.flatMap((page) => {
    const parsed = z
      .object({ id: z.string(), title: z.string().optional() })
      .passthrough()
      .safeParse(page);
    if (!parsed.success) return [];
    return [
      {
        id: parsed.data.id,
        name: parsed.data.title?.trim() || parsed.data.id,
        page,
      },
    ];
  });
}

function withoutPages(spec: JsonObject): JsonObject {
  const { pages: _pages, ...rest } = spec;
  return rest;
}

interface PageChanges {
  before: PageEntry[];
  after: PageEntry[];
  added: PageEntry[];
  changed: PageEntry[];
  removed: PageEntry[];
}

/** The pages `next` adds, changes and removes against `previous`; a page is the same page by its id. */
function diffPages(previous: JsonObject, next: JsonObject): PageChanges {
  const after = pagesOf(next);
  const before = pagesOf(previous);
  const beforeById = new Map(before.map((entry) => [entry.id, entry]));
  const afterIds = new Set(after.map((entry) => entry.id));
  const added = after.filter((entry) => !beforeById.has(entry.id));
  const removed = before.filter((entry) => !afterIds.has(entry.id));
  const changed = after.filter((entry) => {
    const earlier = beforeById.get(entry.id);
    return earlier && !isDeepStrictEqual(earlier.page, entry.page);
  });
  return { before, after, added, changed, removed };
}

function countsOf({ added, changed, removed }: PageChanges): PageCounts {
  return {
    added: added.length,
    changed: changed.length,
    removed: removed.length,
  };
}

/**
 * What changed from `previous` to `next`, at page level: "Added Orders,
 * Customers · Changed Overview · Removed Coupons", with the phrases the text
 * says. A page is the same page by its id. The first version of a mockup says
 * how many pages it was created with.
 */
export function summarizeChange(
  previous: JsonObject | undefined,
  next: JsonObject,
): DescribedSummary {
  return previous
    ? summaryOfChanges(previous, next, diffPages(previous, next))
    : BACKEND_PHRASES.created(pagesOf(next).length);
}

function summaryOfChanges(
  previous: JsonObject,
  next: JsonObject,
  { before, after, added, changed, removed }: PageChanges,
): DescribedSummary {
  const parts = joinSummaries([
    BACKEND_PHRASES.pagesAdded(added.map((entry) => entry.name)),
    BACKEND_PHRASES.pagesChanged(changed.map((entry) => entry.name)),
    BACKEND_PHRASES.pagesRemoved(removed.map((entry) => entry.name)),
  ]);
  if (parts.phrases.length) return parts;
  if (!isDeepStrictEqual(withoutPages(previous), withoutPages(next))) {
    return BACKEND_PHRASES.settings();
  }
  const order = (entries: PageEntry[]) => entries.map((entry) => entry.id);
  return isDeepStrictEqual(order(before), order(after))
    ? BACKEND_PHRASES.unchanged()
    : BACKEND_PHRASES.reordered();
}

/**
 * What a version of `next` says of its change from `previous`, the version it
 * is made from: the summary and phrases `given`, else those of its change,
 * then how many pages it adds, changes and removes.
 */
export function describeChange(
  given: { summary?: string; phrases?: SummaryPhrase[] },
  previous: JsonObject | undefined,
  next: JsonObject,
) {
  const changes = previous && diffPages(previous, next);
  const { summary, phrases } =
    given.summary !== undefined
      ? { summary: given.summary, phrases: given.phrases }
      : previous && changes
        ? summaryOfChanges(previous, next, changes)
        : BACKEND_PHRASES.created(pagesOf(next).length);
  return {
    summary,
    ...(phrases && { phrases }),
    ...(changes && { pages: countsOf(changes) }),
  };
}
