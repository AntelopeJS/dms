import {
  Context,
  Controller,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type {
  AgendaData,
  AgendaEvent,
} from "@antelopejs/interface-dms/base/full-agenda-types";
import type { AgendaSaveResponse } from "@antelopejs/interface-dms/base/full-agenda-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import {
  readAgendaQuery,
  readAgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda";
import { type AgendaRefusal } from "../save";
import { AgendaStore } from "../store";
import { eventDays } from "../time";
import { LEAVE_PEOPLE, seedLeave } from "./data";
import { AGENDA_LEAVE_API, PageAgendaLeave } from "./page";

function final(message: string, field: string): AgendaRefusal {
  return { message, field, retryable: false };
}

const lastDayOf = (event: AgendaEvent) => event.end ?? event.start;

function overlapping(
  next: AgendaEvent,
  events: AgendaEvent[],
): AgendaEvent | undefined {
  return events.find(
    (other) =>
      other.id !== next.id &&
      other.title === next.title &&
      other.start <= lastDayOf(next) &&
      lastDayOf(other) >= next.start,
  );
}

function refuseLeave(
  next: AgendaEvent,
  { events }: { events: AgendaEvent[] },
): AgendaRefusal | undefined {
  if (!LEAVE_PEOPLE.some((name) => name === next.title)) {
    return final("Pick one of the team.", "title");
  }
  if (lastDayOf(next) < next.start) {
    return final("The leave ends before it starts.", "end");
  }
  const clash = overlapping(next, events);
  if (!clash) return undefined;
  return final(
    `${next.title} is already away from ${clash.start} to ${lastDayOf(clash)}.`,
    "start",
  );
}

/** A new leave covers whole days: one drafted with times keeps the days they cover. */
function wholeDays(event: AgendaEvent): AgendaEvent {
  const { from, to } = eventDays(event.start, event.end, event.allDay);
  return {
    ...event,
    allDay: true,
    start: from,
    end: to,
    calendarId: event.calendarId ?? "paid",
  };
}

const store = new AgendaStore(seedLeave, {
  idPrefix: "leave",
  refuse: refuseLeave,
  complete: wholeDays,
});

/**
 * The routes of the "Leave planner" demo: the team's leave over the current
 * year. A save may carry several changes, which the route writes one after
 * the other, refusing a leave that ends before it starts, names nobody of
 * the team, or overlaps another leave of the same person.
 */
export class AgendaLeaveController extends Controller(AGENDA_LEAVE_API) {
  @AuthUserWithPermission(PageAgendaLeave)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageAgendaLeave.agenda.editAction) _user: User,
  ): AgendaSaveResponse {
    return store.save(readAgendaSaveRequest(body));
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageAgendaLeave.agenda.editAction) _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
