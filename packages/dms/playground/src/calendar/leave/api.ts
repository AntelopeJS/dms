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
  CalendarData,
  CalendarEvent,
  CalendarSaveResponse,
} from "@antelopejs/interface-dms/base/calendar";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar-route";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import { type CalendarRefusal } from "../save";
import { CalendarStore } from "../store";
import { endsBeforeStart, eventDays } from "../time";
import { LEAVE_PEOPLE, seedLeave } from "./data";
import { CALENDAR_LEAVE_API, PageCalendarLeave } from "./page";

function final(message: string, field: string): CalendarRefusal {
  return { message, field, retryable: false };
}

const lastDayOf = (event: CalendarEvent) => event.end ?? event.start;

function overlapping(
  next: CalendarEvent,
  events: CalendarEvent[],
): CalendarEvent | undefined {
  return events.find(
    (other) =>
      other.id !== next.id &&
      other.title === next.title &&
      other.start <= lastDayOf(next) &&
      lastDayOf(other) >= next.start,
  );
}

/** Why a leave may not be written: it is one of the team's, ends after it starts, and overlaps no other of the same person. */
export function refuseLeave(
  next: CalendarEvent,
  { events }: { events: CalendarEvent[] },
): CalendarRefusal | undefined {
  if (!LEAVE_PEOPLE.some((name) => name === next.title)) {
    return final("Pick one of the team.", "title");
  }
  if (endsBeforeStart(next)) {
    return final("The leave ends before it starts.", "end");
  }
  const clash = overlapping(next, events);
  if (!clash) return undefined;
  return final(
    `${next.title} is already away from ${clash.start} to ${lastDayOf(clash)}.`,
    "start",
  );
}

/** A new leave covers whole days: one drafted with times keeps the days they cover, and one that ends before it starts stays as sent, for `refuseLeave`. */
export function wholeDays(event: CalendarEvent): CalendarEvent {
  if (endsBeforeStart(event)) return event;
  const { from, to } = eventDays(event.start, event.end, event.allDay);
  return {
    ...event,
    allDay: true,
    start: from,
    end: to,
    categoryId: event.categoryId ?? "paid",
  };
}

const store = new CalendarStore(seedLeave, {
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
export class CalendarLeaveController extends Controller(CALENDAR_LEAVE_API) {
  @AuthUserWithPermission(PageCalendarLeave)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageCalendarLeave.calendar.editAction) _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageCalendarLeave.calendar.editAction) _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
