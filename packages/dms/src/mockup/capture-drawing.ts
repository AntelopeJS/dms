import type { CompositionDefinitions } from "../utils/named-compositions";
import { usesIn } from "./composition-uses";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  pageIdSchema,
} from "./model";
import { digestOf, parseSpecObject } from "./source";

/** What a stored image shows: a page, and a digest of what draws it as the spec holds it. */
export interface FirstPageDrawing {
  page: string;
  drawing: string;
}

function pageEntry(pages: Json | undefined, id: Json | undefined) {
  if (!Array.isArray(pages)) return undefined;
  return pages.find(
    (entry): entry is JsonObject => isJsonObject(entry) && entry.id === id,
  );
}

/** The entry of the first page and of each ancestor above it, which hand it their fixtures. */
function drawingEntries(pages: Json | undefined, first: JsonObject) {
  const entries = [first];
  let parent = pageEntry(pages, first.parent);
  while (parent && !entries.includes(parent)) {
    entries.push(parent);
    parent = pageEntry(pages, parent.parent);
  }
  return entries;
}

/**
 * The first page of the spec text `spec` and a digest of what draws it: its
 * entry, its ancestors' entries, the spec's `modules`, `data` and `layouts`,
 * and each named composition of `definitions` those entries use. The sidebar,
 * the title and the other pages leave the digest as it was. Undefined when the
 * text holds no first page with an id.
 */
export function firstPageDrawing(
  spec: string,
  definitions: CompositionDefinitions,
): FirstPageDrawing | undefined {
  const parsed = parseSpecObject(spec);
  if (!parsed || !Array.isArray(parsed.pages)) return undefined;
  const first = parsed.pages[0];
  if (!isJsonObject(first)) return undefined;
  const id = pageIdSchema.safeParse(first.id);
  if (!id.success) return undefined;
  const entries = drawingEntries(parsed.pages, first);
  const uses = [...usesIn({ pages: entries }).keys()].sort();
  return {
    page: id.data,
    drawing: digestOf(
      JSON.stringify([
        entries,
        parsed.modules ?? null,
        parsed.data ?? null,
        parsed.layouts ?? null,
        uses.map((name) => [name, definitions.get(name) ?? null]),
      ]),
    ),
  };
}
