import { z } from "zod";
import type { JsonValue } from "../../../../dms-core/app/types/json";
import { MOCKUP_COMPONENTS_ENDPOINT } from "./mockupComponents";
import type { MockupVersionSummary } from "./mockupVersions";

/** One prop a named composition declares: the value an instance that gives none draws with, and what it is. */
export interface CompositionProp {
  default?: JsonValue;
  description?: string;
}

/** A named composition of the project, `design/components/<name>.json`: its tree drawn with every prop at its default, or why its file does not read. */
export interface ProjectComposition {
  name: string;
  description?: string;
  props: Readonly<Record<string, CompositionProp>>;
  /** The registry atoms its tree draws, each once. */
  atoms: readonly string[];
  tree?: JsonValue;
  invalid?: string;
  /** Set while no file defines it: a sketch was converted into it, and it waits to be composed. */
  pending?: true;
  /** The mockups whose Compositions or converted sketches use it, and how many each. */
  usedIn: readonly MockupUses[];
}

/** How many Compositions of one mockup use a named composition. */
export interface MockupUses {
  mockup: string;
  places: number;
}

const MAX_TEXT = 2000;

const propSchema = z.object({
  default: z.json().optional(),
  description: z.string().max(MAX_TEXT).optional(),
});

const shortened = z
  .string()
  .transform((text) =>
    text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
  );
const nameSchema = z.string().max(64);

const entrySchema = z.object({
  name: nameSchema,
  description: shortened.optional(),
  props: z.record(z.string(), propSchema),
  atoms: z.array(z.string().max(100)),
  tree: z.json().optional(),
  invalid: shortened.optional(),
  pending: z.literal(true).optional().catch(undefined),
  usedIn: z
    .array(
      z.object({ mockup: z.string(), places: z.number().int().positive() }),
    )
    .catch([]),
});

const listSchema = z.object({ compositions: z.array(z.unknown()) });
const namedSchema = z.object({ name: nameSchema });

function entryOf(raw: unknown): ProjectComposition[] {
  const entry = entrySchema.safeParse(raw);
  if (entry.success) return [entry.data];
  const named = namedSchema.safeParse(raw);
  return named.success
    ? [
        {
          name: named.data.name,
          props: {},
          atoms: [],
          invalid: "The editor could not read this composition.",
          usedIn: [],
        },
      ]
    : [];
}

/**
 * The compositions `GET /api/mockup-components` answered, each read on its
 * own: one the editor cannot read is listed as broken by its name, and never
 * hides the others. The broken ones come after the valid ones. Undefined
 * from an answer of another shape.
 */
export function parseProjectCompositions(
  answer: unknown,
): ProjectComposition[] | undefined {
  const read = listSchema.safeParse(answer).data?.compositions.flatMap(entryOf);
  return (
    read && [
      ...read.filter((entry) => !entry.invalid),
      ...read.filter((entry) => entry.invalid),
    ]
  );
}

/** The places of the other mockups that use a composition, the open one `open` left out. */
export const usedElsewhere = (
  composition: ProjectComposition,
  open: string,
): MockupUses[] => composition.usedIn.filter(({ mockup }) => mockup !== open);

const historySchema = z.object({
  versions: z.array(
    z.object({
      seq: z.number().int().positive(),
      at: z.string(),
      by: z.enum(["ai", "you", "disk"]),
      summary: z.string(),
      phrases: z
        .array(
          z.object({
            kind: z.string(),
            values: z
              .record(z.string(), z.union([z.string(), z.number()]))
              .optional(),
          }),
        )
        .optional()
        .catch(undefined),
    }),
  ),
});

/** The versions of a named composition's history, newest first, or none from an answer of another shape. */
export function parseCompositionHistory(
  answer: unknown,
): MockupVersionSummary[] {
  return historySchema.safeParse(answer).data?.versions ?? [];
}

/** Where a named composition's history is served, `suffix` included (`/3/restore`). */
export const compositionHistoryEndpoint = (name: string, suffix = ""): string =>
  `${MOCKUP_COMPONENTS_ENDPOINT}/${encodeURIComponent(name)}/history${suffix}`;

/** How a mockup places the named composition `name`: the Composition block an agent or a person writes. */
export const compositionInstance = (name: string): string =>
  JSON.stringify({ type: "Composition", options: { uses: name } });
