import { z } from "zod";
import { isString } from "#dms-core/app/utils/type-check";
import { isComposedText } from "#dms-core/app/utils/composedText";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { CalendarProposal } from "../../../types/calendar.generated";
import type { CalendarQuery } from "./calendarData";
import type { CalendarFormDefaults } from "./calendarForm";
import type { CalendarPlacement } from "./calendarModel";
import { isDayKey } from "./calendarTime";

/** The page's query as the router holds it: a key may hold several values. */
export type CalendarPageQuery = Readonly<
  Record<string, string | null | undefined | Array<string | null>>
>;

/** The slot a proposal books: where the new event goes, what its form starts with, what to tell once it opens. */
export interface CalendarBooking {
  placement: CalendarPlacement;
  prefill: CalendarFormDefaults;
  message?: BlockText;
}

/** What the key of booking mode asks for in the page's query: its first value, `undefined` when it is absent or empty. */
export function readProposalValue(
  query: CalendarPageQuery,
  param: string,
): string | undefined {
  if (!Object.hasOwn(query, param)) return undefined;
  const held = query[param];
  const value = Array.isArray(held) ? held[0] : held;
  return value || undefined;
}

/** The page's query without the key of booking mode, the other keys kept as they are. */
export function queryWithoutProposal(
  query: CalendarPageQuery,
  param: string,
): CalendarPageQuery {
  return Object.fromEntries(
    Object.entries(query).filter(([key]) => key !== param),
  );
}

/** The query `propose.url` is read with: the key's value, and the zone the calendar draws in. */
export function proposalQuery(
  param: string,
  value: string,
  timeZone: string,
): CalendarQuery {
  return { [param]: value, tz: timeZone };
}

/** A timed ISO bound: a day alone, or text that is no date, is no instant. */
const instant = z
  .string()
  .refine(
    (text) => !isDayKey(text) && !Number.isNaN(Date.parse(text)),
    "A timed ISO instant",
  );

const blockText = z.custom<BlockText>(
  (text) => isString(text) || isComposedText(text),
  "A text, or a composed text",
);

const proposalSchema = z
  .object({
    start: instant,
    end: instant,
    title: z.string().optional(),
    categoryId: z.string().optional(),
    resourceIds: z.array(z.string()).optional(),
    data: z.record(z.string(), z.json()).optional(),
    message: blockText.optional(),
  })
  .refine((proposal) => Date.parse(proposal.end) > Date.parse(proposal.start), {
    message: "The proposal ends after it starts",
    path: ["end"],
  }) satisfies z.ZodType<unknown, CalendarProposal>;

/**
 * The booking the answer of the proposal route makes, `null` when it is none:
 * instants that do not read as timed ISO instants or do not run forward, or a
 * key of the wrong type. The form of a new event never opens half filled.
 */
export function parseProposal(
  proposal: CalendarProposal,
): CalendarBooking | null {
  const parsed = proposalSchema.safeParse(proposal);
  if (!parsed.success) return null;
  const { start, end, title, categoryId, resourceIds, data, message } =
    parsed.data;
  return {
    placement: {
      start: Date.parse(start),
      end: Date.parse(end),
      allDay: false,
    },
    prefill: {
      ...(title !== undefined && { title }),
      ...(categoryId !== undefined && { categoryId }),
      ...(resourceIds !== undefined && { resourceIds }),
      ...(data !== undefined && { data }),
    },
    ...(message !== undefined && { message }),
  };
}
