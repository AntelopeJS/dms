import type { AgendaEvent } from "../../../types/full-agenda.generated";
import type { BlockSaveLine, SaveEdit } from "../block-save/saveTypes";
import { describeWhen, type AgendaDescribeTools } from "./agendaDescribe";
import type { AgendaEdit } from "./agendaModel";
import { eventBounds } from "./agendaOccurrences";
import { AGENDA_DEFAULT_DURATION_MINUTES } from "./agendaOptions";
import { patchEvent } from "./agendaPatch";

/** What the line of an edit is written with: the agenda's words and zone. */
export interface AgendaSaveLineTools extends Pick<
  AgendaDescribeTools,
  "format" | "t"
> {
  timeZone: string;
}

const EMPTY_EVENT: AgendaEvent = { id: "", title: "", start: "" };

/** The event as it stood before a change, with the fields the change records over its base. */
function eventBefore(change: AgendaEdit): AgendaEvent | undefined {
  return change.base && patchEvent(change.base, change.previous);
}

/** The event as a change leaves it; `undefined` for a delete. */
function eventAfter(
  change: AgendaEdit,
  before: AgendaEvent | undefined,
): AgendaEvent | undefined {
  if (change.kind === "delete") return undefined;
  return patchEvent(before ?? EMPTY_EVENT, change.patch);
}

function whenOf(
  event: AgendaEvent | undefined,
  tools: AgendaSaveLineTools,
): string | undefined {
  const bounds =
    event &&
    eventBounds(event, tools.timeZone, AGENDA_DEFAULT_DURATION_MINUTES);
  return bounds ? describeWhen(bounds, tools) : undefined;
}

/**
 * How the toasts and the review name an edit of an agenda: the event's title
 * (the new one when the change renames it), and when it was and when it is
 * after the change. A change that leaves the time alone gives the time once,
 * as the detail. A new event has no "before", a deleted one no "after".
 */
export function agendaSaveLine(
  edit: SaveEdit<AgendaEdit, AgendaEvent>,
  tools: AgendaSaveLineTools,
): BlockSaveLine {
  const before = eventBefore(edit.change);
  const after = eventAfter(edit.change, before);
  const was = whenOf(before, tools);
  const now = whenOf(after, tools);
  const title = after?.title ?? before?.title ?? "";
  if (was !== undefined && was === now) return { title, detail: now };
  return {
    title,
    ...(was !== undefined && { before: was }),
    ...(now !== undefined && { after: now }),
  };
}
