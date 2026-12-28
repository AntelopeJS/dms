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
import { CalendarStore, type RuleContext } from "../store";
import { eventDays } from "../time";
import {
  READ_ONLY_STORE,
  ROSTER_GROUPS,
  ROSTER_RESOURCES,
  seedRoster,
  storeOfPerson,
} from "./data";
import { CALENDAR_ROSTER_API, PageCalendarRoster } from "./page";

function sameDays(event: CalendarEvent, other: CalendarEvent): boolean {
  const days = eventDays(event.start, event.end, event.allDay);
  const others = eventDays(other.start, other.end, other.allDay);
  return days.from <= others.to && others.from <= days.to;
}

/** Why an entry of the read-only store may not be written, changed or deleted. */
function lockLuxembourg({
  resourceIds = [],
}: CalendarEvent): CalendarRefusal | undefined {
  if (!resourceIds.some((id) => storeOfPerson(id) === READ_ONLY_STORE)) {
    return undefined;
  }
  return {
    message: "The Luxembourg roster is made by the Luxembourg office.",
    field: "resourceIds",
  };
}

function refuseEntry(
  event: CalendarEvent,
  { events }: RuleContext,
): CalendarRefusal | undefined {
  const locked = lockLuxembourg(event);
  if (locked) return locked;
  const person = event.resourceIds?.[0] ?? "";
  const clash = events.find(
    (other) =>
      other.id !== event.id &&
      other.resourceIds?.[0] === person &&
      sameDays(event, other),
  );
  return clash
    ? {
        message: `This person already has an entry that day (${clash.title}).`,
        field: "start",
      }
    : undefined;
}

const store = new CalendarStore(seedRoster, {
  idPrefix: "roster",
  refuse: refuseEntry,
  lock: lockLuxembourg,
  complete: (event) => ({ ...event, categoryId: event.categoryId ?? "work" }),
});

/**
 * The routes of the "Staff roster" demo: the people and their stores come
 * with the events. The save writes a move to another day or person, and
 * refuses the Luxembourg rows and a second entry on a person's day.
 */
export class CalendarRosterController extends Controller(CALENDAR_ROSTER_API) {
  @AuthUserWithPermission(PageCalendarRoster)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return {
      events: store.answer(eventsFor(store.events, query)),
      resources: ROSTER_RESOURCES,
      resourceGroups: ROSTER_GROUPS,
    };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageCalendarRoster.calendar.editAction) _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageCalendarRoster.calendar.editAction) _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
